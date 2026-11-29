/**
 * Weekly leagues (PRD F7 + the 8 tiers from the prototype). Players of the same track and tier compete
 * for one week (Monday 00:00 → Monday 00:00, DEFAULT_TIMEZONE). Pure functions, shared by the API
 * (live standings) and the worker (Monday settlement), so both always agree.
 */
import { LEAGUE, TIERS } from "./config.ts";
import { localDate, startOfLocalDay } from "./dates.ts";

export const LAST_TIER = TIERS.length - 1;
export type Zone = "up" | "down" | "stay";
export type Ranked<T> = T & { rank: number; zone: Zone; newTier: number };

/** order by XP (ties: name), then mark who moves up or down */
export function rankGroup<T extends { xp: number; name: string }>(entries: T[], tier: number): Ranked<T>[] {
  const sorted = [...entries].sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name));
  const n = sorted.length;
  const canDemote = tier > 0 && n >= LEAGUE.minGroupForDemotion;
  return sorted.map((e, i) => {
    const rank = i + 1;
    let zone: Zone = "stay";
    if (e.xp > 0) { // 0 XP this week = not taking part: no promotion, no demotion
      if (tier < LAST_TIER && rank <= LEAGUE.promoteTop) zone = "up";
      else if (canDemote && rank > n - LEAGUE.demoteBottom) zone = "down";
    }
    return { ...e, rank, zone, newTier: zone === "up" ? tier + 1 : zone === "down" ? tier - 1 : tier };
  });
}

/** the league week containing `now`: its Monday (local date) and the instants it starts and ends */
export function leagueWeek(tz: string, now = new Date()) {
  const today = localDate(tz, now);
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  const back = (dow + 6) % 7;
  const start = startOfLocalDay(tz, new Date(now.getTime() - back * 864e5));
  const end = startOfLocalDay(tz, new Date(start.getTime() + 7 * 864e5 + 6 * 3600e3)); // +6 h guards DST shifts
  return { weekStart: localDate(tz, start), start, end };
}
