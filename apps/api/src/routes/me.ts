import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { and, eq, gte, sql } from "drizzle-orm";
import { profile, userLeague, xpEvent } from "@arise/db";
import { localDate, startOfLocalDay, TIERS, visibleStreak } from "@arise/shared";
import type { AppEnv } from "../app.ts";
import { db } from "../db.ts";

const Me = z.object({
  userId: z.string(),
  email: z.string(),
  username: z.string(),
  avatarUrl: z.string().nullable(),
  timezone: z.string(),
  dailyGoal: z.number(),
  xpToday: z.number(),
  xpTotal: z.number(),
  streakCurrent: z.number(),
  streakBest: z.number(),
  leagues: z.array(z.object({ track: z.string(), tier: z.number(), tierId: z.string() })),
});

const validTimezone = (tz: string) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } };

const MePatch = z.object({
  username: z.string().regex(/^[a-zA-Z0-9_]{3,20}$/, "3–20 letters, numbers or _").optional(),
  avatarUrl: z.string().url().nullable().optional(),
  timezone: z.string().refine(validTimezone, "unknown IANA timezone").optional(),
  dailyGoal: z.number().int().min(5).max(500).optional(),
});

async function loadMe(userId: string, email: string) {
  const [p] = await db.select().from(profile).where(eq(profile.userId, userId));
  if (!p) return null;
  const leagues = await db.select().from(userLeague).where(eq(userLeague.userId, userId));
  const [today] = await db
    .select({ xp: sql<number>`coalesce(sum(${xpEvent.amount}), 0)::int` })
    .from(xpEvent)
    .where(and(eq(xpEvent.userId, userId), gte(xpEvent.createdAt, startOfLocalDay(p.timezone))));
  return {
    userId, email,
    username: p.username, avatarUrl: p.avatarUrl, timezone: p.timezone, dailyGoal: p.dailyGoal,
    xpToday: today?.xp ?? 0, xpTotal: p.xpTotal,
    streakCurrent: visibleStreak(p.lastActiveDate, localDate(p.timezone), p.streakCurrent), streakBest: p.streakBest,
    leagues: leagues.map((l) => ({ track: l.track, tier: l.tier, tierId: TIERS[l.tier]?.id ?? "bronze" })),
  };
}

export const meRoutes = new OpenAPIHono<AppEnv>()
  .openapi(
    createRoute({ method: "get", path: "/me", responses: { 200: { description: "Profile, XP, streak, daily goal", content: { "application/json": { schema: Me } } }, 404: { description: "No profile" } } }),
    async (c) => {
      const u = c.get("user");
      const me = await loadMe(u.id, u.email);
      return me ? c.json(me, 200) : c.json({ error: "no_profile" } as never, 404);
    },
  )
  .openapi(
    createRoute({
      method: "patch", path: "/me",
      request: { body: { content: { "application/json": { schema: MePatch } } } },
      responses: { 200: { description: "Updated", content: { "application/json": { schema: Me } } }, 409: { description: "Username taken" } },
    }),
    async (c) => {
      const u = c.get("user");
      const body = c.req.valid("json");
      if (body.username) {
        const clash = await db.execute(sql`select 1 from profile where lower(username) = lower(${body.username}) and user_id <> ${u.id} limit 1`);
        if (clash.length) return c.json({ error: "username_taken" } as never, 409);
      }
      if (Object.keys(body).length) await db.update(profile).set(body).where(eq(profile.userId, u.id));
      return c.json((await loadMe(u.id, u.email))!, 200);
    },
  );
