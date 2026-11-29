import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { and, asc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { vocab, vocabExample } from "@arise/db";
import type { AppEnv } from "../app.ts";
import { db } from "../db.ts";

const Query = z.object({
  level: z.coerce.number().int().min(1).max(7).optional().openapi({ description: "HSK level (default 4)" }),
  lesson: z.string().optional().openapi({ description: "New HSK Course 4A lesson" }),
  q: z.string().max(40).optional().openapi({ description: "Search hanzi, pinyin or meaning" }),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const Word = z.object({
  id: z.number(), hanzi: z.string(), pinyin: z.string(), pos: z.string().nullable(),
  meaningEn: z.string().nullable(), meaningId: z.string().nullable(), hskLevel: z.number(), lesson: z.string().nullable(),
  examples: z.array(z.object({ zh: z.string(), pinyin: z.string().nullable(), translationId: z.string().nullable(), usageNote: z.string().nullable() })),
});

export const vocabRoutes = new OpenAPIHono<AppEnv>().openapi(
  createRoute({
    method: "get", path: "/vocab", request: { query: Query },
    responses: { 200: { description: "Vocabulary with example sentences", content: { "application/json": { schema: z.object({ total: z.number(), items: z.array(Word) }) } } } },
  }),
  async (c) => {
    const { level = 4, lesson, q, limit, offset } = c.req.valid("query");
    const where: SQL[] = [eq(vocab.hskLevel, level)];
    if (lesson) where.push(eq(vocab.lesson, lesson));
    if (q) {
      const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
      where.push(or(ilike(vocab.hanzi, like), ilike(vocab.pinyin, like), ilike(vocab.meaningEn, like), ilike(vocab.meaningId, like))!);
    }
    const cond = and(...where);
    const [{ total } = { total: 0 }] = await db.select({ total: sql<number>`count(*)::int` }).from(vocab).where(cond);
    const words = await db.select().from(vocab).where(cond).orderBy(asc(vocab.id)).limit(limit).offset(offset);
    const ex = words.length
      ? await db.select().from(vocabExample).where(inArray(vocabExample.vocabId, words.map((w) => w.id))).orderBy(asc(vocabExample.sort))
      : [];
    return c.json({
      total,
      items: words.map((w) => ({
        id: w.id, hanzi: w.hanzi, pinyin: w.pinyin, pos: w.pos, meaningEn: w.meaningEn, meaningId: w.meaningId,
        hskLevel: w.hskLevel, lesson: w.lesson,
        examples: ex.filter((e) => e.vocabId === w.id).map(({ zh, pinyin, translationId, usageNote }) => ({ zh, pinyin, translationId, usageNote })),
      })),
    }, 200);
  },
);
