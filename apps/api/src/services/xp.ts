import { and, eq, gte, sql } from "drizzle-orm";
import { profile, xpEvent } from "@arise/db";
import { dailyGoalBonus, localDate, nextStreak, startOfLocalDay, type XpAward } from "@arise/shared";
import type { db } from "../db.ts";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type XpResult = {
  gained: number; // XP from this action
  bonus: number; // daily-goal bonus awarded by this action (0 or 5)
  xpToday: number;
  dailyGoal: number;
  goalReached: boolean;
  streak: number;
  xpTotal: number;
};

/**
 * Record practice + XP for a user inside a transaction:
 * xp_event row(s), daily-goal bonus (once per local day), streak, profile totals.
 * Any practice counts as an active day for the streak, even when it earns 0 XP (e.g. "Lupa").
 */
export async function recordActivity(tx: Tx, userId: string, award: XpAward | null, refId?: string): Promise<XpResult> {
  const [p] = await tx.select().from(profile).where(eq(profile.userId, userId)).for("update");
  if (!p) throw new Error(`no profile for ${userId}`);
  const now = new Date();
  const today = localDate(p.timezone, now);

  const [{ xp: before } = { xp: 0 }] = await tx
    .select({ xp: sql<number>`coalesce(sum(${xpEvent.amount}), 0)::int` })
    .from(xpEvent)
    .where(and(eq(xpEvent.userId, userId), gte(xpEvent.createdAt, startOfLocalDay(p.timezone, now))));

  const gained = award?.amount ?? 0;
  if (award && gained > 0) await tx.insert(xpEvent).values({ userId, amount: gained, track: award.track, reason: award.reason, refId });

  const bonusAward = dailyGoalBonus(before, before + gained, p.dailyGoal);
  const bonus = bonusAward?.amount ?? 0;
  if (bonusAward) await tx.insert(xpEvent).values({ userId, amount: bonus, track: bonusAward.track, reason: bonusAward.reason });

  const streak = nextStreak(p.lastActiveDate, today, p.streakCurrent);
  const xpTotal = p.xpTotal + gained + bonus;
  await tx.update(profile).set({
    xpTotal,
    streakCurrent: streak,
    streakBest: Math.max(p.streakBest, streak),
    lastActiveDate: today,
  }).where(eq(profile.userId, userId));

  const xpToday = before + gained + bonus;
  return { gained, bonus, xpToday, dailyGoal: p.dailyGoal, goalReached: xpToday >= p.dailyGoal, streak, xpTotal };
}
