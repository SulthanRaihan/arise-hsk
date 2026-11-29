import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { and, asc, eq, gte, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { createEmptyCard, fsrs, type Card, type Grade } from "ts-fsrs";
import { cardReview, inWeakDeck, profile, recordActivity, reviewedWeak, userCard, vocab, vocabExample, vocabLesson } from "@arise/db";
import { DIRECTIONS, FLASHCARD, LESSONS_4A, startOfLocalDay, xpForCardReview, type Direction } from "@arise/shared";
import type { AppEnv } from "../app.ts";
import { db } from "../db.ts";

const scheduler = fsrs({ request_retention: FLASHCARD.requestRetention, enable_fuzz: true });

type CardRow = typeof userCard.$inferSelect;
const toFsrs = (r: CardRow): Card => ({
  due: r.dueAt, stability: r.stability, difficulty: r.difficulty, scheduled_days: r.scheduledDays,
  learning_steps: r.learningSteps, reps: r.reps, lapses: r.lapses, state: r.state as Card["state"], last_review: r.lastReviewAt ?? undefined,
});

/** next due date for each rating, so the buttons can show "1m · 10m · 1d · 4d" */
function preview(card: Card, now: Date) {
  const p = scheduler.repeat(card, now);
  return { 1: p[1].card.due.toISOString(), 2: p[2].card.due.toISOString(), 3: p[3].card.due.toISOString(), 4: p[4].card.due.toISOString() };
}

const Deck = z.string().regex(/^(all|weak|lesson:\d{1,2}(,\d{1,2}){0,20}|page:\d{1,2}(,\d{1,2}){0,30})$/).default("all")
  .openapi({ description: "all (HSK 4, syllabus order) | weak | lesson:<n>[,<n>…] (New HSK Course 4A, 1–10) | page:<n>[,<n>…] (vocabulary PDF, 1–21)" });
const Bool = z.enum(["0", "1", "true", "false"]).optional().transform((v) => v === "1" || v === "true");

const DueQuery = z.object({
  direction: z.enum(DIRECTIONS).default("hanzi_to_meaning"),
  deck: Deck,
  limit: z.coerce.number().int().min(1).max(50).default(FLASHCARD.sessionSize),
  shuffle: Bool.openapi({ description: "pick new words at random instead of in deck order" }),
  newCap: z.coerce.number().int().min(0).max(FLASHCARD.maxNewCap).optional()
    .openapi({ description: `today's new-word limit for this session (default ${FLASHCARD.newPerDay})` }),
});

const Example = z.object({ zh: z.string(), pinyin: z.string().nullable(), translationId: z.string().nullable(), usageNote: z.string().nullable() });
const DueCard = z.object({
  vocab: z.object({
    id: z.number(), hanzi: z.string(), pinyin: z.string(), pos: z.string().nullable(),
    meaningEn: z.string().nullable(), meaningId: z.string().nullable(), hskLevel: z.number(), examples: z.array(Example),
  }),
  isNew: z.boolean(),
  state: z.number(),
  preview: z.object({ 1: z.string(), 2: z.string(), 3: z.string(), 4: z.string() }),
});
const DueResponse = z.object({
  cards: z.array(DueCard),
  dueTotal: z.number(),
  newIntroducedToday: z.number(),
  newRemainingToday: z.number(),
});

const ReviewBody = z.object({
  vocabId: z.number().int(),
  direction: z.enum(DIRECTIONS),
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
});
const ReviewResponse = z.object({
  card: z.object({ state: z.number(), due: z.string(), reps: z.number(), lapses: z.number() }),
  xp: z.object({
    gained: z.number(), bonus: z.number(), xpToday: z.number(), dailyGoal: z.number(),
    goalReached: z.boolean(), streak: z.number(), xpTotal: z.number(),
  }),
});

/** syllabus HSK 4 words numbered in order; the vocabulary PDF puts 48 of them on each page */
/** one or more pages/lessons in a single practice deck */
const list = (ns: number[]) => sql.join(ns.map((n) => sql`${n}`), sql`, `);
const pageOf = (ns: number[]) => sql`${vocab.id} in (select id from (
  select id, (row_number() over (order by id) - 1) / ${FLASHCARD.pdfPageSize} + 1 as pg from vocab where hsk_level = 4
) p where p.pg in (${list(ns)}))`;
const lessonOf = (ns: number[]) =>
  sql`${vocab.id} in (select vocab_id from ${vocabLesson} where book = ${FLASHCARD.book} and lesson in (${list(ns)}))`;

function deckFilter(deck: string): { vocabCond: SQL | undefined; weakOnly: boolean } {
  if (deck === "weak") return { vocabCond: undefined, weakOnly: true };
  const [kind, rest = ""] = deck.split(":");
  const ns = [...new Set(rest.split(",").map(Number).filter((n) => n > 0))];
  if (kind === "lesson") return { vocabCond: lessonOf(ns), weakOnly: false };
  if (kind === "page") return { vocabCond: pageOf(ns), weakOnly: false };
  return { vocabCond: eq(vocab.hskLevel, 4), weakOnly: false };
}

const packWords = async (words: (typeof vocab.$inferSelect)[]) => {
  const ids = words.map((w) => w.id);
  const ex = ids.length ? await db.select().from(vocabExample).where(inArray(vocabExample.vocabId, ids)).orderBy(asc(vocabExample.sort)) : [];
  const byWord = new Map<number, typeof ex>();
  for (const e of ex) byWord.set(e.vocabId, [...(byWord.get(e.vocabId) ?? []), e]);
  return (w: typeof vocab.$inferSelect) => ({
    id: w.id, hanzi: w.hanzi, pinyin: w.pinyin, pos: w.pos, meaningEn: w.meaningEn, meaningId: w.meaningId, hskLevel: w.hskLevel,
    examples: (byWord.get(w.id) ?? []).map(({ zh, pinyin, translationId, usageNote }) => ({ zh, pinyin, translationId, usageNote })),
  });
};

const DeckStat = z.object({ total: z.number(), seen: z.number(), due: z.number() });
const DecksResponse = z.object({
  all: DeckStat,
  weak: z.object({ total: z.number() }),
  lessons: z.array(DeckStat.extend({ lesson: z.number(), zh: z.string(), id: z.string() })),
  pages: z.array(DeckStat.extend({ page: z.number(), from: z.string(), to: z.string() })),
  newIntroducedToday: z.number(),
  newPerDay: z.number(),
});

const BrowseQuery = z.object({ direction: z.enum(DIRECTIONS).default("hanzi_to_meaning"), deck: Deck });
const BrowseResponse = z.object({
  cards: z.array(z.object({
    vocab: DueCard.shape.vocab,
    status: z.enum(["new", "learning", "review", "weak"]),
  })),
});

export const cardRoutes = new OpenAPIHono<AppEnv>()
  .openapi(
    createRoute({
      method: "get", path: "/cards/decks", request: { query: z.object({ direction: z.enum(DIRECTIONS).default("hanzi_to_meaning") }) },
      responses: { 200: { description: "Deck list with progress: all, weak, 4A lessons, PDF pages", content: { "application/json": { schema: DecksResponse } } } },
    }),
    async (c) => {
      const userId = c.get("user").id;
      const { direction } = c.req.valid("query");
      const now = new Date();
      const [p] = await db.select({ tz: profile.timezone }).from(profile).where(eq(profile.userId, userId));
      const dayStart = startOfLocalDay(p?.tz ?? "Asia/Shanghai", now);
      const learnAhead = new Date(now.getTime() + FLASHCARD.learnAheadMinutes * 60_000);
      // one row per (word, group): HSK 4 words carry their PDF page, lesson words their lesson
      const rows = await db.execute<{ grp: string; total: number; seen: number; due: number; from: string | null; to: string | null }>(sql`
        with v as (
          select id, hanzi, pinyin, 'page:' || ((row_number() over (order by id) - 1) / ${FLASHCARD.pdfPageSize} + 1) as grp
          from vocab where hsk_level = 4
          union all
          select v.id, v.hanzi, v.pinyin, 'lesson:' || l.lesson from vocab_lesson l join vocab v on v.id = l.vocab_id where l.book = ${FLASHCARD.book}
        ), x as (
          select v.*, uc.vocab_id is not null as seen,
            coalesce(uc.due_at <= ${now.toISOString()}::timestamptz or (uc.state in (1, 3) and uc.due_at <= ${learnAhead.toISOString()}::timestamptz), false) as due
          from v left join user_card uc on uc.vocab_id = v.id and uc.user_id = ${userId} and uc.direction = ${direction}
        )
        select grp, count(*)::int total, count(*) filter (where seen)::int seen, count(*) filter (where due)::int due,
          (array_agg(hanzi order by id))[1] as "from", (array_agg(hanzi order by id desc))[1] as "to"
        from x group by grp`);
      const list = [...rows];
      const get = (g: string) => list.find((r) => r.grp === g);
      const sum = (k: "total" | "seen" | "due") => list.filter((r) => r.grp.startsWith("page:")).reduce((a, r) => a + r[k], 0);
      const [{ n: weak } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(vocab).where(inWeakDeck(userId, vocab.id));
      const [{ n: introduced } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(userCard)
        .where(and(eq(userCard.userId, userId), eq(userCard.direction, direction), gte(userCard.createdAt, dayStart)));
      const pages = list.filter((r) => r.grp.startsWith("page:")).map((r) => ({
        page: Number(r.grp.slice(5)), total: r.total, seen: r.seen, due: r.due, from: r.from ?? "", to: r.to ?? "",
      })).sort((a, b) => a.page - b.page);
      return c.json({
        all: { total: sum("total"), seen: sum("seen"), due: sum("due") },
        weak: { total: weak },
        lessons: LESSONS_4A.map((l) => {
          const r = get(`lesson:${l.n}`);
          return { lesson: l.n, zh: l.zh, id: l.id, total: r?.total ?? 0, seen: r?.seen ?? 0, due: r?.due ?? 0 };
        }),
        pages,
        newIntroducedToday: introduced,
        newPerDay: FLASHCARD.newPerDay,
      }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "get", path: "/cards/browse", request: { query: BrowseQuery },
      responses: { 200: { description: "Every word of a deck in deck order (free study, no scheduling)", content: { "application/json": { schema: BrowseResponse } } } },
    }),
    async (c) => {
      const userId = c.get("user").id;
      const { direction, deck } = c.req.valid("query");
      const { vocabCond, weakOnly } = deckFilter(deck);
      const rows = await db.select({ word: vocab, state: userCard.state, lapses: userCard.lapses }).from(vocab)
        .leftJoin(userCard, and(eq(userCard.vocabId, vocab.id), eq(userCard.userId, userId), eq(userCard.direction, direction)))
        .where(weakOnly ? inWeakDeck(userId, vocab.id) : vocabCond)
        .orderBy(asc(vocab.id));
      const pack = await packWords(rows.map((r) => r.word));
      return c.json({
        cards: rows.map((r) => ({
          vocab: pack(r.word),
          status: r.state == null ? "new" as const
            : (r.lapses ?? 0) >= FLASHCARD.weakMinLapses ? "weak" as const
            : r.state === 2 ? "review" as const : "learning" as const,
        })),
      }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "get", path: "/cards/due", request: { query: DueQuery },
      responses: { 200: { description: "Due cards first, then new cards (daily limit)", content: { "application/json": { schema: DueResponse } } } },
    }),
    async (c) => {
      const userId = c.get("user").id;
      const { direction, deck, limit, shuffle, newCap } = c.req.valid("query");
      const now = new Date();
      const [p] = await db.select({ tz: profile.timezone }).from(profile).where(eq(profile.userId, userId));
      const dayStart = startOfLocalDay(p?.tz ?? "Asia/Shanghai", now);
      const { vocabCond, weakOnly } = deckFilter(deck);

      const mine = and(eq(userCard.userId, userId), eq(userCard.direction, direction));
      // learning/relearning cards due within the next minutes are shown now ("learn ahead"), so a session never stalls
      const learnAhead = new Date(now.getTime() + FLASHCARD.learnAheadMinutes * 60_000);
      const dueCond = or(lte(userCard.dueAt, now), and(inArray(userCard.state, [1, 3]), lte(userCard.dueAt, learnAhead)));
      // weak deck: practise its cards even before they are due, but not one reviewed in the last 10 minutes
      // (otherwise the same cards would come back forever and the session would never end)
      const reviewCond = weakOnly
        ? and(mine, inWeakDeck(userId, userCard.vocabId), or(sql`${userCard.lastReviewAt} is null`, lte(userCard.lastReviewAt, new Date(now.getTime() - 10 * 60_000))))
        : and(mine, dueCond, vocabCond);

      const [{ n: dueTotal } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(userCard).innerJoin(vocab, eq(vocab.id, userCard.vocabId)).where(reviewCond);
      const due = await db.select({ card: userCard, word: vocab }).from(userCard).innerJoin(vocab, eq(vocab.id, userCard.vocabId))
        .where(reviewCond).orderBy(asc(userCard.dueAt)).limit(limit);

      const [{ n: introduced } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(userCard)
        .where(and(mine, gte(userCard.createdAt, dayStart)));
      // weak words met in Reading/Writing but never studied as a card come in as new cards, outside the daily limit
      const newRemaining = weakOnly ? limit : Math.max(0, (newCap ?? FLASHCARD.newPerDay) - introduced);
      const newCount = Math.min(newRemaining, limit - due.length);
      const fresh = newCount > 0
        ? await db.select().from(vocab).where(and(weakOnly ? inWeakDeck(userId, vocab.id) : vocabCond,
            sql`not exists (select 1 from user_card uc where uc.user_id = ${userId} and uc.direction = ${direction} and uc.vocab_id = ${vocab.id})`))
            .orderBy(shuffle ? sql`random()` : asc(vocab.id)).limit(newCount)
        : [];

      const pack = await packWords([...due.map((d) => d.word), ...fresh]);

      const empty = createEmptyCard(now);
      return c.json({
        cards: [
          ...due.map(({ card, word }) => ({ vocab: pack(word), isNew: false, state: card.state, preview: preview(toFsrs(card), now) })),
          ...fresh.map((w) => ({ vocab: pack(w), isNew: true, state: 0, preview: preview(empty, now) })),
        ],
        dueTotal, newIntroducedToday: introduced, newRemainingToday: newRemaining,
      }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post", path: "/cards/review",
      request: { body: { content: { "application/json": { schema: ReviewBody } } } },
      responses: {
        200: { description: "New FSRS schedule + XP", content: { "application/json": { schema: ReviewResponse } } },
        404: { description: "Unknown word" },
      },
    }),
    async (c) => {
      const userId = c.get("user").id;
      const { vocabId, direction, rating } = c.req.valid("json");
      const [word] = await db.select({ id: vocab.id }).from(vocab).where(eq(vocab.id, vocabId));
      if (!word) return c.json({ error: "unknown_vocab" } as never, 404);

      const result = await db.transaction(async (tx) => {
        const now = new Date();
        const [row] = await tx.select().from(userCard)
          .where(and(eq(userCard.userId, userId), eq(userCard.vocabId, vocabId), eq(userCard.direction, direction as Direction)))
          .for("update");
        const next = scheduler.next(row ? toFsrs(row) : createEmptyCard(now), now, rating as Grade).card;
        const values = {
          state: next.state, stability: next.stability, difficulty: next.difficulty, scheduledDays: next.scheduled_days,
          learningSteps: next.learning_steps, reps: next.reps, lapses: next.lapses, dueAt: next.due, lastReviewAt: now,
        };
        if (row) {
          await tx.update(userCard).set(values)
            .where(and(eq(userCard.userId, userId), eq(userCard.vocabId, vocabId), eq(userCard.direction, direction)));
        } else {
          await tx.insert(userCard).values({ userId, vocabId, direction, ...values, createdAt: now });
        }
        await tx.insert(cardReview).values({ userId, vocabId, direction, rating, reviewedAt: now });
        await reviewedWeak(tx, userId, vocabId, rating);
        const xp = await recordActivity(tx, userId, xpForCardReview(rating), `card:${vocabId}:${direction}`);
        return { card: { state: next.state, due: next.due.toISOString(), reps: next.reps, lapses: next.lapses }, xp };
      });
      return c.json(result, 200);
    },
  );
