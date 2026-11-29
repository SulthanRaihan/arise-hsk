/** Statistics page: XP per day, vocabulary progress, due forecast, reading/writing performance. */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { eq, sql } from "drizzle-orm";
import { profile } from "@arise/db";
import { leagueWeek, localDate, OBJECTIVE_CATEGORIES, WRITING_CATEGORIES } from "@arise/shared";
import type { AppEnv } from "../app.ts";
import { db } from "../db.ts";

const DAYS = 28;

const StatsResponse = z.object({
  streak: z.number(), streakBest: z.number(), xpTotal: z.number(), xpWeek: z.number(),
  days: z.array(z.object({ date: z.string(), flashcard: z.number(), reading: z.number(), writing: z.number(), bonus: z.number(), total: z.number() })),
  words: z.object({ total: z.number(), known: z.number(), learning: z.number(), mature: z.number() }),
  due: z.array(z.object({ date: z.string(), cards: z.number() })),
  reading: z.array(z.object({ category: z.enum(OBJECTIVE_CATEGORIES), items: z.number(), accuracy: z.number().nullable() })),
  writing: z.array(z.object({ category: z.enum(WRITING_CATEGORIES), graded: z.number(), avg: z.number().nullable() })),
});

export const statsRoutes = new OpenAPIHono<AppEnv>().openapi(
  createRoute({ method: "get", path: "/stats", responses: { 200: { description: "Personal statistics", content: { "application/json": { schema: StatsResponse } } } } }),
  async (c) => {
    const userId = c.get("user").id;
    const [p] = await db.select().from(profile).where(eq(profile.userId, userId));
    const tz = p?.timezone ?? "Asia/Shanghai";
    const now = new Date();

    // XP per local day, last 28 days (days without XP included)
    const xpRows = [...await db.execute<{ d: string; track: string; xp: number }>(sql`
      select to_char(created_at at time zone ${tz}, 'YYYY-MM-DD') d, track::text, sum(amount)::int xp
      from xp_event where user_id = ${userId} and created_at > now() - interval '${sql.raw(String(DAYS + 1))} days'
      group by 1, 2`)];
    const days = Array.from({ length: DAYS }, (_, i) => {
      const date = localDate(tz, new Date(now.getTime() - (DAYS - 1 - i) * 864e5));
      const get = (t: string) => xpRows.filter((r) => r.d === date && r.track === t).reduce((a, r) => a + r.xp, 0);
      const row = { date, flashcard: get("flashcard"), reading: get("reading"), writing: get("writing"), bonus: get("all") };
      return { ...row, total: row.flashcard + row.reading + row.writing + row.bonus };
    });
    const w = leagueWeek(tz, now);
    const [{ xp: xpWeek } = { xp: 0 }] = [...await db.execute<{ xp: number }>(sql`
      select coalesce(sum(amount), 0)::int xp from xp_event where user_id = ${userId} and created_at >= ${w.start.toISOString()}::timestamptz`)];

    // HSK 4 words: a word counts once, by its best card in either direction
    const [words] = [...await db.execute<{ total: number; known: number; learning: number; mature: number }>(sql`
      with best as (
        select vocab_id, max(state) st, max(stability) stab from user_card where user_id = ${userId} group by vocab_id
      )
      select (select count(*) from vocab where hsk_level = 4)::int total,
        count(*) filter (where b.st = 2)::int known,
        count(*) filter (where b.st in (1, 3))::int learning,
        count(*) filter (where b.st = 2 and b.stab >= 21)::int mature
      from best b join vocab v on v.id = b.vocab_id and v.hsk_level = 4`)];

    // cards due on each of the next 7 local days (today includes anything overdue)
    const dueRows = [...await db.execute<{ d: string; n: number }>(sql`
      select to_char(greatest(due_at, now()) at time zone ${tz}, 'YYYY-MM-DD') d, count(*)::int n
      from user_card where user_id = ${userId} and due_at < now() + interval '8 days' group by 1`)];
    const due = Array.from({ length: 7 }, (_, i) => {
      const date = localDate(tz, new Date(now.getTime() + i * 864e5));
      return { date, cards: dueRows.find((r) => r.d === date)?.n ?? 0 };
    });

    const rRows = [...await db.execute<{ category: string; items: number; acc: number | null }>(sql`
      select q.category::text, sum(q.item_count)::int items, (sum(a.score * q.item_count) / nullif(sum(q.item_count), 0))::float acc
      from question_attempt a join question q on q.id = a.question_id where a.user_id = ${userId} group by 1`)];
    const wRows = [...await db.execute<{ category: string; n: number; avg: number | null }>(sql`
      select q.category::text, count(*)::int n, avg(s.score)::float avg
      from writing_submission s join question q on q.id = s.question_id where s.user_id = ${userId} and s.status = 'graded' group by 1`)];

    return c.json({
      streak: p?.streakCurrent ?? 0, streakBest: p?.streakBest ?? 0, xpTotal: p?.xpTotal ?? 0, xpWeek,
      days, due,
      words: words ?? { total: 1000, known: 0, learning: 0, mature: 0 },
      reading: OBJECTIVE_CATEGORIES.map((category) => {
        const r = rRows.find((x) => x.category === category);
        return { category, items: r?.items ?? 0, accuracy: r?.acc ?? null };
      }),
      writing: WRITING_CATEGORIES.map((category) => {
        const r = wRows.find((x) => x.category === category);
        return { category, graded: r?.n ?? 0, avg: r?.avg ?? null };
      }),
    }, 200);
  },
);
