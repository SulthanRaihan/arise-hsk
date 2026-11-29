/**
 * League standings and the Monday settlement. XP for a track = that track's xp_event rows plus the
 * daily-goal bonus (track "all", which counts toward every leaderboard per the PRD).
 */
import { and, eq, sql } from "drizzle-orm";
import { LAST_TIER, leagueWeek, rankGroup, type Ranked } from "@arise/shared";
import type { Db } from "./index.ts";
import { leagueWeek as leagueWeekTable, userLeague } from "./schema.ts";

export type Track = "flashcard" | "reading" | "writing";
export type Member = { userId: string; name: string; avatarUrl: string | null; xp: number };

/** everyone in one tier of a track, with their XP between two instants */
export async function tierMembers(db: Db, track: Track, tier: number, start: Date, end: Date): Promise<Member[]> {
  const rows = await db.execute<{ user_id: string; username: string; avatar_url: string | null; xp: number }>(sql`
    select ul.user_id, p.username, p.avatar_url,
      coalesce((select sum(x.amount) from xp_event x
        where x.user_id = ul.user_id and x.track in (${track}, 'all')
          and x.created_at >= ${start.toISOString()}::timestamptz and x.created_at < ${end.toISOString()}::timestamptz), 0)::int as xp
    from user_league ul join profile p on p.user_id = ul.user_id
    where ul.track = ${track} and ul.tier = ${tier}`);
  return [...rows].map((r) => ({ userId: r.user_id, name: r.username, avatarUrl: r.avatar_url, xp: r.xp }));
}

/**
 * Close the week that started on `weekStart` for every track: store each player's final rank and move
 * them up or down. Idempotent: a track that already has rows for that week is skipped.
 */
export async function settleWeek(db: Db, tz: string, weekStartInstant: Date) {
  const w = leagueWeek(tz, new Date(weekStartInstant.getTime() + 3600e3));
  const done: Record<string, number> = {};
  for (const track of ["flashcard", "reading", "writing"] as const) {
    await db.transaction(async (tx) => {
      const [already] = await tx.select({ n: sql<number>`count(*)::int` }).from(leagueWeekTable)
        .where(and(eq(leagueWeekTable.weekStart, w.weekStart), eq(leagueWeekTable.track, track)));
      if (already && already.n > 0) return;
      const tiers = await tx.selectDistinct({ tier: userLeague.tier }).from(userLeague).where(eq(userLeague.track, track));
      let n = 0;
      for (const { tier } of tiers) {
        const ranked: Ranked<Member>[] = rankGroup(await tierMembers(tx as unknown as Db, track, tier, w.start, w.end), tier);
        if (!ranked.length) continue;
        await tx.insert(leagueWeekTable).values(ranked.map((r) => ({
          weekStart: w.weekStart, track, userId: r.userId, tier, groupNo: 1, xp: r.xp, finalRank: r.rank,
          newTier: Math.min(LAST_TIER, Math.max(0, r.newTier)),
        }))).onConflictDoNothing();
        for (const r of ranked.filter((x) => x.newTier !== tier)) {
          await tx.update(userLeague).set({ tier: r.newTier }).where(and(eq(userLeague.userId, r.userId), eq(userLeague.track, track)));
        }
        n += ranked.length;
      }
      done[track] = n;
    });
  }
  return { weekStart: w.weekStart, settled: done };
}

/** settle the week before the current one if it was missed (worker start, or the Monday job) */
export async function settlePreviousWeek(db: Db, tz: string, now = new Date()) {
  const current = leagueWeek(tz, now);
  return settleWeek(db, tz, new Date(current.start.getTime() - 7 * 864e5));
}
