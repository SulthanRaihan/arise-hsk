/**
 * Writing (PRD F3, F5): get a task, submit an answer, poll for the grade.
 * Stage 1 (instant check) runs here and rejects clear mistakes at once. Stage 2 (AI) runs in the worker
 * through the pg-boss queue: the owner's answers go to `claude -p`, everyone else's to Ollama. Without an
 * AI grader the submission ends as "failed" with the example answer, so nobody is left waiting.
 */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { dailyQuota, profile, question, userCard, vocab, writingSubmission } from "@arise/db";
import {
  instantCheck, localDate, PictureKey, QUEUES, QUOTA, TOPICS, type VocabSetPayload, WRITING_CATEGORIES,
  type PicturePayload, type WritingCategory,
} from "@arise/shared";
import type { AppEnv } from "../app.ts";
import { db } from "../db.ts";
import { graderFor } from "../env.ts";
import { queue } from "../queue.ts";

const Category = z.enum(WRITING_CATEGORIES);
const Task = z.object({ id: z.string(), category: Category, payload: z.any(), done: z.boolean() });
const NextResponse = z.object({ task: Task.nullable(), quota: z.object({ used: z.number(), limit: z.number() }), grader: z.enum(["claude-cli", "ollama", "none"]) });
const Submission = z.object({
  id: z.string(), questionId: z.string(), status: z.enum(["queued", "graded", "failed"]), answerText: z.string(),
  score: z.number().nullable(), feedback: z.any(), provider: z.string().nullable(), createdAt: z.string(),
});

async function today(userId: string) {
  const [p] = await db.select({ tz: profile.timezone }).from(profile).where(eq(profile.userId, userId));
  return localDate(p?.tz ?? "Asia/Shanghai", new Date());
}

/**
 * A paragraph task: a topic the user hasn't had in their last 15 tasks, and 6–8 of the words that fit
 * that topic. Up to half are words the user has already studied (practice what you learned), the rest
 * are drawn at random from the topic's list, so tasks spread over the whole HSK 4 vocabulary.
 */
async function vocabSetFor(userId: string): Promise<VocabSetPayload> {
  const recent = await db.select({ zh: sql<string>`${question.payload}->'topic'->>'zh'` }).from(question)
    .where(and(eq(question.category, "writing_vocab_set"), sql`${question.payload}->>'owner' = ${userId}`))
    .orderBy(desc(question.createdAt)).limit(15);
  const recentZh = new Set(recent.map((r) => r.zh));
  const fresh = TOPICS.filter((t) => !recentZh.has(t.zh));
  const topic = (fresh.length ? fresh : TOPICS)[Math.floor(Math.random() * (fresh.length || TOPICS.length))]!;

  const rows = await db.select({ id: vocab.id, hanzi: vocab.hanzi, pinyin: vocab.pinyin, meaningId: vocab.meaningId, meaningEn: vocab.meaningEn })
    .from(vocab).where(inArray(vocab.id, topic.words));
  const studied = new Set((await db.selectDistinct({ id: userCard.vocabId }).from(userCard)
    .where(and(eq(userCard.userId, userId), inArray(userCard.vocabId, topic.words)))).map((r) => r.id));
  const shuffle = <T,>(xs: T[]) => xs.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  const n = 6 + Math.floor(Math.random() * 3);
  const known = shuffle(rows.filter((w) => studied.has(w.id))).slice(0, Math.floor(n / 2));
  const rest = shuffle(rows.filter((w) => !known.includes(w))).slice(0, n - known.length);
  const picked = shuffle([...known, ...rest]);
  return { topic: { zh: topic.zh, id: topic.id }, words: picked.map((w) => ({ id: w.id, hanzi: w.hanzi, pinyin: w.pinyin, meaning: w.meaningId ?? w.meaningEn ?? "" })) };
}

const submitted = (userId: string) => sql`exists (select 1 from writing_submission s where s.user_id = ${userId} and s.question_id = ${question.id})`;

export const writingRoutes = new OpenAPIHono<AppEnv>()
  .openapi(
    createRoute({
      method: "get", path: "/writing/next",
      request: { query: z.object({ category: Category, fresh: z.enum(["0", "1"]).optional(), exclude: z.string().uuid().optional(), task: z.string().uuid().optional().openapi({ description: "practise this task again (from history)" }) }) },
      responses: { 200: { description: "A writing task (picture from the bank, or a word set made for this user)", content: { "application/json": { schema: NextResponse } } } },
    }),
    async (c) => {
      const user = c.get("user");
      const { category, fresh, exclude, task } = c.req.valid("query");
      const day = await today(user.id);
      const [qu] = await db.select({ n: dailyQuota.newItemsServed }).from(dailyQuota)
        .where(and(eq(dailyQuota.userId, user.id), eq(dailyQuota.date, day), eq(dailyQuota.category, category)));
      const quota = { used: qu?.n ?? 0, limit: QUOTA.newItemsPerDay };
      const grader = graderFor(user.email);

      let row: typeof question.$inferSelect | undefined;
      if (task) {
        [row] = await db.select().from(question).where(and(eq(question.id, task), eq(question.category, category)));
        const owner = (row?.payload as { owner?: string } | undefined)?.owner;
        if (owner && owner !== user.id) row = undefined;
      } else if (category === "writing_vocab_set") {
        // keep showing the user's open word set until they submit it, unless they ask for a new one
        if (fresh !== "1") {
          [row] = await db.select().from(question).where(and(eq(question.category, category), sql`${question.payload}->>'owner' = ${user.id}`, sql`not ${submitted(user.id)}`))
            .orderBy(desc(question.createdAt)).limit(1);
        }
        if (!row) {
          const payload = { ...(await vocabSetFor(user.id)), owner: user.id };
          [row] = await db.insert(question).values({ category, payload, answerKey: {}, itemCount: 1, vocabIds: payload.words.map((w) => w.id), sourceModel: "app" }).returning();
        }
      } else {
        const notThis = exclude ? sql`${question.id} <> ${exclude}::uuid` : sql`true`;
        [row] = await db.select().from(question).where(and(eq(question.category, category), eq(question.status, "active"), notThis, sql`not ${submitted(user.id)}`))
          .orderBy(sql`random()`).limit(1);
        // all done: practise an old one again
        row ??= (await db.select().from(question).where(and(eq(question.category, category), eq(question.status, "active"), notThis)).orderBy(sql`random()`).limit(1))[0];
      }
      if (!row) return c.json({ task: null, quota, grader }, 200);
      const { owner: _owner, ...payload } = row.payload as Record<string, unknown>;
      const [s] = await db.select({ id: writingSubmission.id }).from(writingSubmission)
        .where(and(eq(writingSubmission.userId, user.id), eq(writingSubmission.questionId, row.id))).limit(1);
      return c.json({ task: { id: row.id, category: row.category as WritingCategory, payload, done: !!s }, quota, grader }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post", path: "/writing/submissions",
      request: { body: { content: { "application/json": { schema: z.object({ questionId: z.string().uuid(), text: z.string().min(1).max(2000) }) } } } },
      responses: {
        200: { description: "Queued for AI grading (or finished at once when no grader is available)", content: { "application/json": { schema: Submission } } },
        404: { description: "Unknown task" },
        422: { description: "Instant check failed", content: { "application/json": { schema: z.object({ error: z.literal("instant_check"), problems: z.array(z.string()) }) } } },
      },
    }),
    async (c) => {
      const user = c.get("user");
      const { questionId, text } = c.req.valid("json");
      const [q] = await db.select().from(question).where(eq(question.id, questionId));
      if (!q || !(WRITING_CATEGORIES as readonly string[]).includes(q.category)) return c.json({ error: "unknown_task" } as never, 404);
      const category = q.category as WritingCategory;
      const check = instantCheck(category, text, q.payload as PicturePayload | VocabSetPayload);
      if (!check.ok) return c.json({ error: "instant_check" as const, problems: check.problems }, 422);

      const provider = graderFor(user.email);
      const day = await today(user.id);
      const sample = category === "writing_picture" ? PictureKey.safeParse(q.answerKey) : null;
      const row = await db.transaction(async (tx) => {
        const [prev] = await tx.select({ id: writingSubmission.id }).from(writingSubmission)
          .where(and(eq(writingSubmission.userId, user.id), eq(writingSubmission.questionId, questionId))).limit(1);
        if (!prev) {
          await tx.insert(dailyQuota).values({ userId: user.id, date: day, category, newItemsServed: 1 })
            .onConflictDoUpdate({ target: [dailyQuota.userId, dailyQuota.date, dailyQuota.category], set: { newItemsServed: sql`${dailyQuota.newItemsServed} + 1` } });
        }
        const [s] = await tx.insert(writingSubmission).values({
          userId: user.id, questionId, answerText: text.trim(), provider,
          ...(provider === "none"
            ? { status: "failed" as const, gradedAt: new Date(), feedback: { reason: "no_grader", missing: check.missing, sample: sample?.success ? sample.data : null } }
            : { status: "queued" as const, feedback: { missing: check.missing } }),
        }).returning();
        return s!;
      });
      if (provider !== "none") {
        try { await (await queue()).send(QUEUES.gradeWriting, { submissionId: row.id }); }
        catch (e) {
          console.error("queue send failed", e);
          await db.update(writingSubmission).set({ status: "failed", gradedAt: new Date(), feedback: { reason: "queue_down", missing: check.missing } }).where(eq(writingSubmission.id, row.id));
          row.status = "failed";
        }
      }
      return c.json({ ...row, createdAt: row.createdAt.toISOString() }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "get", path: "/writing/submissions/{id}",
      request: { params: z.object({ id: z.string().uuid() }) },
      responses: { 200: { description: "Status and grade", content: { "application/json": { schema: Submission } } }, 404: { description: "Not found" } },
    }),
    async (c) => {
      const user = c.get("user");
      const { id } = c.req.valid("param");
      const [s] = await db.select().from(writingSubmission).where(and(eq(writingSubmission.id, id), eq(writingSubmission.userId, user.id)));
      if (!s) return c.json({ error: "not_found" } as never, 404);
      // a grade that never arrives (worker down) is reported as failed after 6 minutes (a local model on CPU is slow)
      if (s.status === "queued" && Date.now() - s.createdAt.getTime() > 360_000) {
        const fb = { ...(s.feedback as object), reason: "timeout" };
        await db.update(writingSubmission).set({ status: "failed", gradedAt: new Date(), feedback: fb }).where(eq(writingSubmission.id, id));
        Object.assign(s, { status: "failed", feedback: fb });
      }
      return c.json({ ...s, createdAt: s.createdAt.toISOString() }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "get", path: "/writing/summary",
      responses: { 200: { description: "Per writing category: today's quota, bank size, average score", content: { "application/json": { schema: z.object({ grader: z.enum(["claude-cli", "ollama", "none"]), categories: z.array(z.object({ category: Category, quotaUsed: z.number(), quotaLimit: z.number(), available: z.number(), graded: z.number(), avgScore: z.number().nullable() })) }) } } } },
    }),
    async (c) => {
      const user = c.get("user");
      const day = await today(user.id);
      const categories = await Promise.all(WRITING_CATEGORIES.map(async (category) => {
        const [qu] = await db.select({ n: dailyQuota.newItemsServed }).from(dailyQuota)
          .where(and(eq(dailyQuota.userId, user.id), eq(dailyQuota.date, day), eq(dailyQuota.category, category)));
        const [avail] = category === "writing_picture"
          ? await db.select({ n: sql<number>`count(*)::int` }).from(question).where(and(eq(question.category, category), eq(question.status, "active")))
          : [{ n: 1 }];
        const [g] = await db.select({ n: sql<number>`count(*)::int`, avg: sql<number | null>`avg(${writingSubmission.score})::float` })
          .from(writingSubmission).innerJoin(question, eq(question.id, writingSubmission.questionId))
          .where(and(eq(writingSubmission.userId, user.id), eq(question.category, category), eq(writingSubmission.status, "graded")));
        return { category, quotaUsed: qu?.n ?? 0, quotaLimit: QUOTA.newItemsPerDay, available: avail?.n ?? 0, graded: g?.n ?? 0, avgScore: g?.avg ?? null };
      }));
      return c.json({ grader: graderFor(user.email), categories }, 200);
    },
  );
