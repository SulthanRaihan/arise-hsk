/** Weekly leagues per track (PRD F7) and all-time totals. */
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { and, desc, eq, lte, sql } from "drizzle-orm";
import { leagueWeek as leagueWeekTable, tierMembers, userLeague } from "@arise/db";
import { LEAGUE, leagueWeek, rankGroup, TIERS } from "@arise/shared";
import type { AppEnv } from "../app.ts";
import { db } from "../db.ts";
import { env } from "../env.ts";

const Track = z.enum(["flashcard", "reading", "writing"]);
const Entry = z.object({
  rank: z.number(), name: z.string(), avatarUrl: z.string().nullable(), xp: z.number(),
  you: z.boolean(), zone: z.enum(["up", "down", "stay"]), medals: z.number(),
});
const WeekResponse = z.object({
  period: z.literal("week"), track: Track, tier: z.number(), tierId: z.string(),
  weekStart: z.string(), endsAt: z.string(), promoteTop: z.number(), demoteBottom: z.number(),
  entries: z.array(Entry),
  lastWeek: z.object({ weekStart: z.string(), rank: z.number(), of: z.number(), xp: z.number(), from: z.number(), to: z.number() }).nullable(),
  tiers: z.array(z.object({ tier: z.number(), id: z.string(), players: z.number() })),
});
const AllResponse = z.object({ period: z.literal("all"), track: Track, entries: z.array(Entry) });

/** medals = weeks finished in the top 3 with some XP (the PRD's "badge"), per user, all tracks */
async function medalsOf(userIds: string[]) {
  if (!userIds.length) return new Map<string, number>();
  const rows = await db.select({ userId: leagueWeekTable.userId, n: sql<number>`count(*)::int` }).from(leagueWeekTable)
    .where(and(lte(leagueWeekTable.finalRank, 3), sql`${leagueWeekTable.xp} > 0`, sql`${leagueWeekTable.userId} in ${userIds}`))
    .groupBy(leagueWeekTable.userId);
  return new Map(rows.map((r) => [r.userId, r.n]));
}

export const leaderboardRoutes = new OpenAPIHono<AppEnv>().openapi(
  createRoute({
    method: "get", path: "/leaderboard",
    request: { query: z.object({ track: Track.default("flashcard"), period: z.enum(["week", "all"]).default("week") }) },
    responses: { 200: { description: "This week's league for the user's tier, or all-time totals", content: { "application/json": { schema: z.union([WeekResponse, AllResponse]) } } } },
  }),
  async (c) => {
    const me = c.get("user").id;
    const { track, period } = c.req.valid("query");

    if (period === "all") {
      const rows = await db.execute<{ user_id: string; username: string; avatar_url: string | null; xp: number }>(sql`
        select p.user_id, p.username, p.avatar_url, coalesce(sum(x.amount), 0)::int as xp
        from profile p left join xp_event x on x.user_id = p.user_id and x.track in (${track}, 'all')
        group by p.user_id, p.username, p.avatar_url order by xp desc, p.username limit 100`);
      const list = [...rows];
      const medals = await medalsOf(list.map((r) => r.user_id));
      return c.json({
        period: "all" as const, track,
        entries: list.map((r, i) => ({ rank: i + 1, name: r.username, avatarUrl: r.avatar_url, xp: r.xp, you: r.user_id === me, zone: "stay" as const, medals: medals.get(r.user_id) ?? 0 })),
      }, 200);
    }

    const w = leagueWeek(env.DEFAULT_TIMEZONE);
    const [mine] = await db.select({ tier: userLeague.tier }).from(userLeague).where(and(eq(userLeague.userId, me), eq(userLeague.track, track)));
    const tier = mine?.tier ?? 0;
    const ranked = rankGroup(await tierMembers(db, track, tier, w.start, w.end), tier);
    const medals = await medalsOf(ranked.map((r) => r.userId));
    const [last] = await db.select().from(leagueWeekTable)
      .where(and(eq(leagueWeekTable.userId, me), eq(leagueWeekTable.track, track), sql`${leagueWeekTable.weekStart} < ${w.weekStart}`))
      .orderBy(desc(leagueWeekTable.weekStart)).limit(1);
    let lastWeek = null;
    if (last && last.xp > 0) { // a week without XP has no meaningful result to show
      const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(leagueWeekTable)
        .where(and(eq(leagueWeekTable.weekStart, last.weekStart), eq(leagueWeekTable.track, track), eq(leagueWeekTable.tier, last.tier)));
      lastWeek = { weekStart: String(last.weekStart), rank: last.finalRank, of: n, xp: last.xp, from: last.tier, to: last.newTier };
    }
    const counts = await db.select({ tier: userLeague.tier, n: sql<number>`count(*)::int` }).from(userLeague)
      .where(eq(userLeague.track, track)).groupBy(userLeague.tier);
    const tiers = TIERS.map((t, i) => ({ tier: i, id: t.id, players: counts.find((c) => c.tier === i)?.n ?? 0 }));
    return c.json({
      tiers,
      period: "week" as const, track, tier, tierId: TIERS[tier]?.id ?? "bronze",
      weekStart: w.weekStart, endsAt: w.end.toISOString(), promoteTop: LEAGUE.promoteTop, demoteBottom: LEAGUE.demoteBottom,
      entries: ranked.map((r) => ({ rank: r.rank, name: r.name, avatarUrl: r.avatarUrl, xp: r.xp, you: r.userId === me, zone: r.zone, medals: medals.get(r.userId) ?? 0 })),
      lastWeek,
    }, 200);
  },
);
