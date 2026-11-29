/**
 * History: what the user practised, to look back at the feedback and do it again.
 * A reading answer key is only ever returned for questions the user has already answered.
 */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { and, desc, eq, sql } from "drizzle-orm";
import { question, questionAttempt, writingSubmission } from "@arise/db";
import { AnswerKey, grade, OBJECTIVE_CATEGORIES, WRITING_CATEGORIES } from "@arise/shared";
import type { AppEnv } from "../app.ts";
import { db } from "../db.ts";

const Page = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20), offset: z.coerce.number().int().min(0).default(0) });

/** a short preview of a reading question: its first Chinese text, gaps removed */
function snippet(category: string, payload: Record<string, unknown>) {
  const text = category === "reading_p1_sentence" || category === "reading_p1_dialog"
    ? ((payload.items as { text?: string; a?: string }[])[0]?.text ?? (payload.items as { a?: string }[])[0]?.a ?? "")
    : String(payload.passage ?? "");
  return text.replace(/\[\[\d\]\]|（　）/g, "＿").slice(0, 34);
}

export const historyRoutes = new OpenAPIHono<AppEnv>()
  .openapi(
    createRoute({
      method: "get", path: "/history/reading", request: { query: Page },
      responses: { 200: { description: "Reading attempts, newest first", content: { "application/json": { schema: z.object({ items: z.array(z.object({
        attemptId: z.number(), questionId: z.string(), category: z.enum(OBJECTIVE_CATEGORIES), correct: z.number(), total: z.number(), at: z.string(), snippet: z.string(),
      })), more: z.boolean() }) } } } },
    }),
    async (c) => {
      const userId = c.get("user").id;
      const { limit, offset } = c.req.valid("query");
      const rows = await db.select({ a: questionAttempt, q: { id: question.id, category: question.category, itemCount: question.itemCount, payload: question.payload } })
        .from(questionAttempt).innerJoin(question, eq(question.id, questionAttempt.questionId))
        .where(eq(questionAttempt.userId, userId)).orderBy(desc(questionAttempt.createdAt)).limit(limit + 1).offset(offset);
      return c.json({
        items: rows.slice(0, limit).map(({ a, q }) => ({
          attemptId: a.id, questionId: q.id, category: q.category as (typeof OBJECTIVE_CATEGORIES)[number],
          correct: Math.round(a.score * q.itemCount), total: q.itemCount, at: a.createdAt.toISOString(),
          snippet: snippet(q.category, q.payload as Record<string, unknown>),
        })),
        more: rows.length > limit,
      }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "get", path: "/history/writing", request: { query: Page },
      responses: { 200: { description: "Writing submissions, newest first", content: { "application/json": { schema: z.object({ items: z.array(z.object({
        id: z.string(), questionId: z.string(), category: z.enum(WRITING_CATEGORIES), status: z.enum(["queued", "graded", "failed"]),
        score: z.number().nullable(), verdict: z.string().nullable(), at: z.string(), title: z.string(), thumb: z.string().nullable(), answer: z.string(),
      })), more: z.boolean() }) } } } },
    }),
    async (c) => {
      const userId = c.get("user").id;
      const { limit, offset } = c.req.valid("query");
      const rows = await db.select({ s: writingSubmission, q: { category: question.category, payload: question.payload } })
        .from(writingSubmission).innerJoin(question, eq(question.id, writingSubmission.questionId))
        .where(eq(writingSubmission.userId, userId)).orderBy(desc(writingSubmission.createdAt)).limit(limit + 1).offset(offset);
      return c.json({
        items: rows.slice(0, limit).map(({ s, q }) => {
          const p = q.payload as { word?: { hanzi: string }; image?: { thumb: string }; topic?: { zh: string } };
          return {
            id: s.id, questionId: s.questionId, category: q.category as (typeof WRITING_CATEGORIES)[number], status: s.status,
            score: s.score, verdict: (s.feedback as { verdict?: string } | null)?.verdict ?? null, at: s.createdAt.toISOString(),
            title: p.word?.hanzi ?? p.topic?.zh ?? "", thumb: p.image?.thumb ?? null, answer: s.answerText.slice(0, 60),
          };
        }),
        more: rows.length > limit,
      }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "get", path: "/questions/{id}/review", request: { params: z.object({ id: z.string().uuid() }) },
      responses: {
        200: { description: "An answered reading question with the user's answers, the key and explanations", content: { "application/json": { schema: z.object({
          question: z.object({ id: z.string(), category: z.enum(OBJECTIVE_CATEGORIES), payload: z.any(), itemCount: z.number() }),
          attempts: z.array(z.object({ answers: z.array(z.string().nullable()), correct: z.number(), at: z.string() })),
          result: z.object({ items: z.array(z.object({ answer: z.string(), given: z.string().nullable(), correct: z.boolean(), explanation: z.string() })), correct: z.number(), total: z.number() }),
        }) } } },
        404: { description: "Not answered by this user" },
      },
    }),
    async (c) => {
      const userId = c.get("user").id;
      const { id } = c.req.valid("param");
      const attempts = await db.select().from(questionAttempt)
        .where(and(eq(questionAttempt.userId, userId), eq(questionAttempt.questionId, id))).orderBy(desc(questionAttempt.createdAt));
      const [q] = await db.select().from(question).where(eq(question.id, id));
      if (!q || !attempts.length || !(OBJECTIVE_CATEGORIES as readonly string[]).includes(q.category)) return c.json({ error: "not_found" } as never, 404);
      const latest = attempts[0]!.answers as (string | null)[];
      const r = grade(AnswerKey.parse(q.answerKey), latest);
      return c.json({
        question: { id: q.id, category: q.category as (typeof OBJECTIVE_CATEGORIES)[number], payload: q.payload, itemCount: q.itemCount },
        attempts: attempts.map((a) => ({ answers: a.answers as (string | null)[], correct: Math.round(a.score * q.itemCount), at: a.createdAt.toISOString() })),
        result: { items: r.items, correct: r.correct, total: r.total },
      }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "get", path: "/questions/{id}", request: { params: z.object({ id: z.string().uuid() }) },
      responses: {
        200: { description: "One reading question to practise again (no answer key)", content: { "application/json": { schema: z.object({
          id: z.string(), category: z.enum(OBJECTIVE_CATEGORIES), payload: z.any(), itemCount: z.number(),
          lastResult: z.object({ correct: z.number(), total: z.number(), at: z.string() }).nullable(),
        }) } } },
        404: { description: "Unknown question" },
      },
    }),
    async (c) => {
      const userId = c.get("user").id;
      const { id } = c.req.valid("param");
      const [q] = await db.select().from(question).where(eq(question.id, id));
      if (!q || !(OBJECTIVE_CATEGORIES as readonly string[]).includes(q.category)) return c.json({ error: "not_found" } as never, 404);
      const [last] = await db.select({ score: questionAttempt.score, at: questionAttempt.createdAt }).from(questionAttempt)
        .where(and(eq(questionAttempt.userId, userId), eq(questionAttempt.questionId, id))).orderBy(sql`${questionAttempt.createdAt} desc`).limit(1);
      return c.json({
        id: q.id, category: q.category as (typeof OBJECTIVE_CATEGORIES)[number], payload: q.payload, itemCount: q.itemCount,
        lastResult: last ? { correct: Math.round(last.score * q.itemCount), total: q.itemCount, at: last.at.toISOString() } : null,
      }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "get", path: "/writing/tasks/{id}", request: { params: z.object({ id: z.string().uuid() }) },
      responses: {
        200: { description: "A writing task the user has worked on (photo + word, or topic + words)", content: { "application/json": { schema: z.object({ id: z.string(), category: z.enum(WRITING_CATEGORIES), payload: z.any() }) } } },
        404: { description: "Not found" },
      },
    }),
    async (c) => {
      const userId = c.get("user").id;
      const { id } = c.req.valid("param");
      const [q] = await db.select().from(question).where(eq(question.id, id));
      if (!q || !(WRITING_CATEGORIES as readonly string[]).includes(q.category)) return c.json({ error: "not_found" } as never, 404);
      const { owner, ...payload } = q.payload as Record<string, unknown>;
      // a word set belongs to the user it was made for; picture tasks are shared
      if (owner && owner !== userId) return c.json({ error: "not_found" } as never, 404);
      return c.json({ id: q.id, category: q.category as (typeof WRITING_CATEGORIES)[number], payload }, 200);
    },
  );
