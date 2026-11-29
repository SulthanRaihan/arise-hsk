/**
 * Reading practice (PRD F4, F6, F8). Questions come from the bank the worker fills; nothing is generated
 * on request. answer_key leaves the server only in the reply to an answer.
 *
 * Quota (counted per item, reset at local midnight): until 10 new items are done today, questions the
 * user has never answered come first (those using words they are learning, then newest). After that:
 * 30% unseen, 70% review (last answered wrong first, then least recently seen).
 */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { and, eq, sql } from "drizzle-orm";
import { dailyQuota, profile, question, questionAttempt, questionReport } from "@arise/db";
import {
  AnswerKey, grade, localDate, QUOTA, READING_CATEGORIES, type ReadingCategory, startOfLocalDay, xpForReading,
} from "@arise/shared";
import type { AppEnv } from "../app.ts";
import { db } from "../db.ts";
import { recordActivity } from "../services/xp.ts";

const Category = z.enum(READING_CATEGORIES);
const Letter = z.enum(["A", "B", "C", "D", "E", "F"]);

const QuestionOut = z.object({
  id: z.string(), category: Category, payload: z.any(), itemCount: z.number(),
  mode: z.enum(["new", "review"]),
  lastResult: z.object({ correct: z.number(), total: z.number(), at: z.string() }).nullable(),
});
const NextResponse = z.object({
  question: QuestionOut.nullable(),
  quota: z.object({ used: z.number(), limit: z.number() }),
  unseen: z.number(),
  notice: z.enum(["quota_done", "bank_empty", "nothing"]).nullable(),
});
const ItemResult = z.object({ answer: Letter, given: Letter.nullable(), correct: z.boolean(), explanation: z.string() });
const AnswerResponse = z.object({
  items: z.array(ItemResult), correct: z.number(), total: z.number(), firstAttempt: z.boolean(),
  xp: z.object({ gained: z.number(), bonus: z.number(), xpToday: z.number(), dailyGoal: z.number(), goalReached: z.boolean(), streak: z.number(), xpTotal: z.number() }),
  quota: z.object({ used: z.number(), limit: z.number() }),
});
const SummaryResponse = z.object({
  categories: z.array(z.object({
    category: Category, questions: z.number(), unseen: z.number(), quotaUsed: z.number(), quotaLimit: z.number(),
    attempts: z.number(), accuracy: z.number().nullable(),
  })),
});

async function userDay(userId: string) {
  const [p] = await db.select({ tz: profile.timezone }).from(profile).where(eq(profile.userId, userId));
  const tz = p?.tz ?? "Asia/Shanghai";
  const now = new Date();
  return { today: localDate(tz, now), dayStart: startOfLocalDay(tz, now) };
}

async function quotaUsed(userId: string, today: string, category: ReadingCategory) {
  const [q] = await db.select({ n: dailyQuota.newItemsServed }).from(dailyQuota)
    .where(and(eq(dailyQuota.userId, userId), eq(dailyQuota.date, today), eq(dailyQuota.category, category)));
  return q?.n ?? 0;
}

/** newest-first unseen question, preferring ones that use words the user reviewed in the last 14 days */
async function pickUnseen(userId: string, category: ReadingCategory, exclude: string | null) {
  const rows = await db.execute<{ id: string }>(sql`
    select q.id from question q
    where q.category = ${category} and q.status = 'active'
      and not exists (select 1 from question_attempt a where a.user_id = ${userId} and a.question_id = q.id)
      and (${exclude}::uuid is null or q.id <> ${exclude}::uuid)
    order by cardinality(array(
        select unnest(q.vocab_ids) intersect
        select uc.vocab_id from user_card uc where uc.user_id = ${userId} and uc.last_review_at > now() - interval '14 days'
      )) desc, q.created_at desc
    limit 1`);
  return [...rows][0]?.id ?? null;
}

/** review: last answered wrong first, then least recently seen; not something already done today if avoidable */
async function pickReview(userId: string, category: ReadingCategory, exclude: string | null, dayStart: Date) {
  const rows = await db.execute<{ id: string }>(sql`
    with last as (
      select distinct on (question_id) question_id, is_correct, created_at
      from question_attempt where user_id = ${userId} order by question_id, created_at desc
    )
    select q.id from question q join last l on l.question_id = q.id
    where q.category = ${category} and q.status = 'active'
      and (${exclude}::uuid is null or q.id <> ${exclude}::uuid)
    order by (l.created_at >= ${dayStart.toISOString()}::timestamptz), l.is_correct, l.created_at
    limit 1`);
  return [...rows][0]?.id ?? null;
}

async function countUnseen(userId: string, category: ReadingCategory) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(question).where(and(
    eq(question.category, category), eq(question.status, "active"),
    sql`not exists (select 1 from question_attempt a where a.user_id = ${userId} and a.question_id = ${question.id})`,
  ));
  return r?.n ?? 0;
}

export const questionRoutes = new OpenAPIHono<AppEnv>()
  .openapi(
    createRoute({
      method: "get", path: "/questions/summary",
      responses: { 200: { description: "Per reading category: bank size, unseen, today's quota, accuracy", content: { "application/json": { schema: SummaryResponse } } } },
    }),
    async (c) => {
      const userId = c.get("user").id;
      const { today } = await userDay(userId);
      const rows = await db.execute<{ category: ReadingCategory; questions: number; unseen: number; used: number; attempts: number; accuracy: number | null }>(sql`
        select q.category,
          count(*) filter (where q.status = 'active')::int as questions,
          count(*) filter (where q.status = 'active' and not exists (
            select 1 from question_attempt a where a.user_id = ${userId} and a.question_id = q.id))::int as unseen,
          coalesce((select new_items_served from daily_quota d where d.user_id = ${userId} and d.date = ${today} and d.category = q.category), 0)::int as used,
          (select count(*) from question_attempt a join question q2 on q2.id = a.question_id where a.user_id = ${userId} and q2.category = q.category)::int as attempts,
          (select sum(a.score * q2.item_count) / nullif(sum(q2.item_count), 0) from question_attempt a join question q2 on q2.id = a.question_id
            where a.user_id = ${userId} and q2.category = q.category)::float as accuracy
        from question q group by q.category`);
      const list = [...rows];
      return c.json({
        categories: READING_CATEGORIES.map((category) => {
          const r = list.find((x) => x.category === category);
          return {
            category, questions: r?.questions ?? 0, unseen: r?.unseen ?? 0, quotaUsed: r?.used ?? 0,
            quotaLimit: QUOTA.newItemsPerDay, attempts: r?.attempts ?? 0, accuracy: r?.accuracy ?? null,
          };
        }),
      }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "get", path: "/questions/next",
      request: { query: z.object({ category: Category, exclude: z.string().uuid().optional() }) },
      responses: { 200: { description: "Next question by the quota rules (no answer key) + today's quota", content: { "application/json": { schema: NextResponse } } } },
    }),
    async (c) => {
      const userId = c.get("user").id;
      const { category, exclude = null } = c.req.valid("query");
      const { today, dayStart } = await userDay(userId);
      const used = await quotaUsed(userId, today, category);
      const quotaLeft = used < QUOTA.newItemsPerDay;

      let id: string | null = null, mode: "new" | "review" = "new", notice: "quota_done" | "bank_empty" | "nothing" | null = null;
      const preferNew = quotaLeft || Math.random() < QUOTA.afterQuotaNewShare;
      if (preferNew) {
        id = await pickUnseen(userId, category, exclude);
        if (!id) { id = await pickReview(userId, category, exclude, dayStart); mode = "review"; if (quotaLeft) notice = "bank_empty"; }
      } else {
        notice = "quota_done";
        id = await pickReview(userId, category, exclude, dayStart); mode = "review";
        if (!id) { id = await pickUnseen(userId, category, exclude); mode = "new"; }
      }
      if (!id && exclude) id = exclude; // a bank of one: show it again rather than nothing
      if (!id) notice = "nothing";

      let out: z.infer<typeof QuestionOut> | null = null;
      if (id) {
        const [q] = await db.select().from(question).where(eq(question.id, id));
        const [last] = await db.select({ score: questionAttempt.score, at: questionAttempt.createdAt }).from(questionAttempt)
          .where(and(eq(questionAttempt.userId, userId), eq(questionAttempt.questionId, id))).orderBy(sql`${questionAttempt.createdAt} desc`).limit(1);
        if (q) {
          out = {
            id: q.id, category: q.category as ReadingCategory, payload: q.payload, itemCount: q.itemCount,
            mode: last ? "review" : "new",
            lastResult: last ? { correct: Math.round(last.score * q.itemCount), total: q.itemCount, at: last.at.toISOString() } : null,
          };
        }
      }
      return c.json({ question: out, quota: { used, limit: QUOTA.newItemsPerDay }, unseen: await countUnseen(userId, category), notice }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post", path: "/questions/{id}/answer",
      request: {
        params: z.object({ id: z.string().uuid() }),
        body: { content: { "application/json": { schema: z.object({ answers: z.array(Letter.nullable()).min(1).max(6) }) } } },
      },
      responses: {
        200: { description: "Right/wrong per item + explanation + XP", content: { "application/json": { schema: AnswerResponse } } },
        400: { description: "Wrong number of answers" },
        404: { description: "Unknown question" },
      },
    }),
    async (c) => {
      const userId = c.get("user").id;
      const { id } = c.req.valid("param");
      const { answers } = c.req.valid("json");
      const [q] = await db.select().from(question).where(eq(question.id, id));
      if (!q || !(READING_CATEGORIES as readonly string[]).includes(q.category)) return c.json({ error: "unknown_question" } as never, 404);
      if (answers.length !== q.itemCount) return c.json({ error: "answer_count" } as never, 400);
      const key = AnswerKey.parse(q.answerKey);
      const result = grade(key, answers);
      const category = q.category as ReadingCategory;
      const { today, dayStart } = await userDay(userId);

      const out = await db.transaction(async (tx) => {
        const earlier = await tx.select({ at: questionAttempt.createdAt }).from(questionAttempt)
          .where(and(eq(questionAttempt.userId, userId), eq(questionAttempt.questionId, id)));
        const firstAttempt = earlier.length === 0;
        const doneToday = earlier.some((e) => e.at >= dayStart);
        await tx.insert(questionAttempt).values({ userId, questionId: id, answers, score: result.score, isCorrect: result.correct === result.total });
        if (firstAttempt) {
          await tx.insert(dailyQuota).values({ userId, date: today, category, newItemsServed: q.itemCount })
            .onConflictDoUpdate({ target: [dailyQuota.userId, dailyQuota.date, dailyQuota.category], set: { newItemsServed: sql`${dailyQuota.newItemsServed} + ${q.itemCount}` } });
        }
        // XP once per question per day, so answering the same question again can't farm XP
        const xp = await recordActivity(tx, userId, doneToday ? null : xpForReading(result.correct), `question:${id}`);
        const [qu] = await tx.select({ n: dailyQuota.newItemsServed }).from(dailyQuota)
          .where(and(eq(dailyQuota.userId, userId), eq(dailyQuota.date, today), eq(dailyQuota.category, category)));
        return { firstAttempt, xp, used: qu?.n ?? 0 };
      });
      return c.json({
        items: result.items.map((i) => ({ ...i, given: i.given as z.infer<typeof Letter> | null })),
        correct: result.correct, total: result.total, firstAttempt: out.firstAttempt, xp: out.xp,
        quota: { used: out.used, limit: QUOTA.newItemsPerDay },
      }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post", path: "/questions/{id}/report",
      request: {
        params: z.object({ id: z.string().uuid() }),
        body: { content: { "application/json": { schema: z.object({ reason: z.enum(["wrong_answer", "ambiguous", "out_of_level", "other"]), note: z.string().max(500).optional() }) } } },
      },
      responses: {
        200: { description: "Report saved; 2+ reports pull the question from the bank", content: { "application/json": { schema: z.object({ reported: z.boolean(), flagged: z.boolean() }) } } },
        404: { description: "Unknown question" },
      },
    }),
    async (c) => {
      const userId = c.get("user").id;
      const { id } = c.req.valid("param");
      const { reason, note } = c.req.valid("json");
      const [q] = await db.select({ id: question.id }).from(question).where(eq(question.id, id));
      if (!q) return c.json({ error: "unknown_question" } as never, 404);
      const res = await db.transaction(async (tx) => {
        const ins = await tx.insert(questionReport).values({ userId, questionId: id, reason, note }).onConflictDoNothing().returning({ id: questionReport.id });
        if (!ins.length) {
          const [cur] = await tx.select({ status: question.status }).from(question).where(eq(question.id, id));
          return { reported: false, flagged: cur?.status === "flagged" };
        }
        const [upd] = await tx.update(question).set({
          reportCount: sql`${question.reportCount} + 1`,
          status: sql`case when ${question.reportCount} + 1 >= ${QUOTA.reportsToFlag} then 'flagged'::question_status else ${question.status} end`,
        }).where(eq(question.id, id)).returning({ status: question.status });
        return { reported: true, flagged: upd?.status === "flagged" };
      });
      return c.json(res, 200);
    },
  );

