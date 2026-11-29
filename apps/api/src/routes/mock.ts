/**
 * Mock test (模拟考试): the official HSK 4 layout — 听力 1–32, 阅读 33–64, 书写 65–70 — assembled from the
 * question bank (unseen questions first). Answers are graded with the same rules as practice. Scores follow
 * the HSK scale: 100 per section, 300 in total, 180 to pass.
 */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { mockTest, question, writingSubmission } from "@arise/db";
import { type Category, TOPICS } from "@arise/shared";
import type { AppEnv } from "../app.ts";
import { db } from "../db.ts";
import { answerObjective, submitWriting } from "../services/practice.ts";

type Section = "listening" | "reading" | "writing";
type PlanItem = { section: Section; questionId: string; category: Category; from: number; to: number };

/** the official layout: how many numbered items each part needs */
const LAYOUT: { section: Section; category: Category; items: number }[] = [
  { section: "listening", category: "listening_p1", items: 14 },
  { section: "listening", category: "listening_p2", items: 18 },
  { section: "reading", category: "reading_p1_sentence", items: 5 },
  { section: "reading", category: "reading_p1_dialog", items: 5 },
  { section: "reading", category: "reading_p2_short", items: 8 },
  { section: "reading", category: "reading_p2_long", items: 7 },
  { section: "reading", category: "reading_p3", items: 7 },
  { section: "writing", category: "writing_picture", items: 5 },
];
export const MINUTES: Record<Section, number> = { listening: 25, reading: 30, writing: 25 };

/** pick questions of one category adding up to `target` items, unseen first */
async function fill(userId: string, category: Category, target: number) {
  const rows = await db.execute<{ id: string; item_count: number; seen: boolean }>(sql`
    select q.id, q.item_count, exists (select 1 from question_attempt a where a.user_id = ${userId} and a.question_id = q.id)
      or exists (select 1 from writing_submission s where s.user_id = ${userId} and s.question_id = q.id) as seen
    from question q where q.category = ${category} and q.status = 'active' order by random()`);
  const list = [...rows].sort((a, b) => Number(a.seen) - Number(b.seen)).slice(0, 60);
  // exact subset sum (e.g. 7 = 2 + 2 + 3), preferring questions earlier in the list (unseen first)
  const best = new Map<number, number[]>([[0, []]]);
  list.forEach((r, i) => {
    for (const [sum, idx] of [...best.entries()].sort((a, b) => b[0] - a[0])) {
      const t = sum + r.item_count;
      if (t <= target && !best.has(t)) best.set(t, [...idx, i]);
    }
  });
  const reach = Math.max(...[...best.keys()]);
  return (best.get(target) ?? best.get(reach)!).map((i) => ({ id: list[i]!.id, n: list[i]!.item_count }));
}

const Out = z.object({
  id: z.string(), createdAt: z.string(), finishedAt: z.string().nullable(),
  minutes: z.object({ listening: z.number(), reading: z.number(), writing: z.number() }),
  items: z.array(z.object({ section: z.enum(["listening", "reading", "writing"]), questionId: z.string(), category: z.string(), from: z.number(), to: z.number(), payload: z.any() })),
  result: z.any().nullable(),
});

async function view(m: typeof mockTest.$inferSelect) {
  const plan = m.plan as PlanItem[];
  const qs = await db.select({ id: question.id, payload: question.payload }).from(question).where(inArray(question.id, plan.map((p) => p.questionId)));
  let result = m.result as Record<string, unknown> | null;
  if (result) {
    // writing scores arrive later from the grader
    const ids = (result.writing as { submissionIds: string[] }).submissionIds;
    const subs = ids.length ? await db.select({ id: writingSubmission.id, questionId: writingSubmission.questionId, status: writingSubmission.status, score: writingSubmission.score })
      .from(writingSubmission).where(inArray(writingSubmission.id, ids)) : [];
    const essayId = (result.writing as { essayQuestionId: string }).essayQuestionId;
    const pics = subs.filter((s) => s.questionId !== essayId), essay = subs.find((s) => s.questionId === essayId);
    const pending = subs.some((s) => s.status === "queued");
    const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
    const writingScore = Math.round(0.6 * avg(pics.map((s) => s.score ?? 0)) + 0.4 * (essay?.score ?? 0));
    const ls = result.listening as { correct: number; total: number }, rd = result.reading as { correct: number; total: number };
    const listening = Math.round((ls.correct / Math.max(1, ls.total)) * 100), reading = Math.round((rd.correct / Math.max(1, rd.total)) * 100);
    result = {
      ...result, pending, submissions: subs,
      scores: { listening, reading, writing: writingScore, total: listening + reading + writingScore, pass: listening + reading + writingScore >= 180 },
    };
  }
  return {
    id: m.id, createdAt: m.createdAt.toISOString(), finishedAt: m.finishedAt?.toISOString() ?? null, minutes: MINUTES,
    items: plan.map((p) => {
      const { owner: _o, ...payload } = (qs.find((q) => q.id === p.questionId)?.payload ?? {}) as Record<string, unknown>;
      return { ...p, payload };
    }),
    result,
  };
}

export const mockRoutes = new OpenAPIHono<AppEnv>()
  .openapi(
    createRoute({ method: "post", path: "/mock", responses: { 200: { description: "A new mock test", content: { "application/json": { schema: Out } } } } }),
    async (c) => {
      const userId = c.get("user").id;
      const plan: PlanItem[] = [];
      const next: Record<Section, number> = { listening: 1, reading: 33, writing: 65 };
      for (const part of LAYOUT) {
        for (const q of await fill(userId, part.category, part.items)) {
          plan.push({ section: part.section, questionId: q.id, category: part.category, from: next[part.section], to: next[part.section] + q.n - 1 });
          next[part.section] += q.n;
        }
      }
      // 70: an essay on a topic, no required words (like the real exam)
      const topic = TOPICS[Math.floor(Math.random() * TOPICS.length)]!;
      const [essay] = await db.insert(question).values({
        category: "writing_vocab_set", payload: { topic: { zh: topic.zh, id: topic.id }, words: [], owner: userId, essay: true },
        answerKey: {}, itemCount: 1, vocabIds: [], sourceModel: "mock",
      }).returning({ id: question.id });
      plan.push({ section: "writing", questionId: essay!.id, category: "writing_vocab_set", from: next.writing, to: next.writing });
      const [m] = await db.insert(mockTest).values({ userId, plan }).returning();
      return c.json(await view(m!), 200);
    },
  )
  .openapi(
    createRoute({ method: "get", path: "/mock", responses: { 200: { description: "Past mock tests", content: { "application/json": { schema: z.object({ items: z.array(z.object({ id: z.string(), createdAt: z.string(), finishedAt: z.string().nullable(), scores: z.any().nullable() })) }) } } } } }),
    async (c) => {
      const userId = c.get("user").id;
      const rows = await db.select().from(mockTest).where(eq(mockTest.userId, userId)).orderBy(desc(mockTest.createdAt)).limit(20);
      const items = await Promise.all(rows.map(async (m) => ({ id: m.id, createdAt: m.createdAt.toISOString(), finishedAt: m.finishedAt?.toISOString() ?? null, scores: m.result ? (await view(m)).result?.scores ?? null : null })));
      return c.json({ items }, 200);
    },
  )
  .openapi(
    createRoute({ method: "get", path: "/mock/{id}", request: { params: z.object({ id: z.string().uuid() }) }, responses: { 200: { description: "Mock test", content: { "application/json": { schema: Out } } }, 404: { description: "Not found" } } }),
    async (c) => {
      const [m] = await db.select().from(mockTest).where(and(eq(mockTest.id, c.req.valid("param").id), eq(mockTest.userId, c.get("user").id)));
      if (!m) return c.json({ error: "not_found" } as never, 404);
      return c.json(await view(m), 200);
    },
  )
  .openapi(
    createRoute({
      method: "post", path: "/mock/{id}/submit",
      request: {
        params: z.object({ id: z.string().uuid() }),
        body: { content: { "application/json": { schema: z.object({
          answers: z.record(z.string(), z.array(z.enum(["A", "B", "C", "D", "E", "F"]).nullable())),
          writing: z.record(z.string(), z.string().max(2000)),
        }) } } },
      },
      responses: { 200: { description: "Graded (writing keeps grading in the background)", content: { "application/json": { schema: Out } } }, 404: { description: "Not found" }, 409: { description: "Already submitted" } },
    }),
    async (c) => {
      const user = c.get("user");
      const { answers, writing } = c.req.valid("json");
      const [m] = await db.select().from(mockTest).where(and(eq(mockTest.id, c.req.valid("param").id), eq(mockTest.userId, user.id)));
      if (!m) return c.json({ error: "not_found" } as never, 404);
      if (m.finishedAt) return c.json({ error: "already_submitted" } as never, 409);
      const plan = m.plan as PlanItem[];
      const rows = await db.select().from(question).where(inArray(question.id, plan.map((p) => p.questionId)));
      const tally = { listening: { correct: 0, total: 0 }, reading: { correct: 0, total: 0 } };
      const submissionIds: string[] = [];
      let essayQuestionId = "";
      for (const p of plan) {
        const q = rows.find((r) => r.id === p.questionId);
        if (!q) continue;
        if (p.section === "writing") {
          if (p.category === "writing_vocab_set") essayQuestionId = q.id;
          const r = await submitWriting(user, q, writing[q.id] ?? "", { skipCheck: true });
          if (r.ok) submissionIds.push(r.row.id);
        } else {
          const given = (answers[q.id] ?? []).slice(0, q.itemCount);
          while (given.length < q.itemCount) given.push(null);
          const r = await answerObjective(user.id, q, given);
          tally[p.section].correct += r.result.correct;
          tally[p.section].total += r.result.total;
        }
      }
      const [done] = await db.update(mockTest).set({ answers: { answers, writing }, result: { ...tally, writing: { submissionIds, essayQuestionId } }, finishedAt: new Date() })
        .where(eq(mockTest.id, m.id)).returning();
      return c.json(await view(done!), 200);
    },
  );
