import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { sql } from "drizzle-orm";
import { account, profile, session, user, userLeague, verification } from "@arise/db";
import { TRACKS } from "@arise/shared";
import { db } from "./db.ts";
import { env, trustedOrigins } from "./env.ts";

/** "Sulthan Raihan" / "sulthan.r@x" → "sulthan_raihan", made unique with a number suffix */
async function uniqueUsername(seed: string) {
  const base = (seed.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "user").slice(0, 16);
  for (let n = 0; n < 1000; n++) {
    const candidate = n ? `${base}${n}` : base;
    const taken = await db.execute(sql`select 1 from profile where lower(username) = ${candidate} limit 1`);
    if (!taken.length) return candidate;
  }
  return `${base}_${Date.now().toString(36)}`;
}

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  basePath: "/api/auth",
  trustedOrigins,
  database: drizzleAdapter(db, { provider: "pg", schema: { user, session, account, verification } }),
  // Primary login (Google may be unreachable from mainland China without a VPN)
  emailAndPassword: { enabled: true, minPasswordLength: 8, autoSignIn: true },
  socialProviders:
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
      : {},
  databaseHooks: {
    user: {
      create: {
        // every new account gets a profile and starts in Bronze on all three ladders
        after: async (u) => {
          const username = await uniqueUsername(u.name || u.email.split("@")[0] || "user");
          await db.insert(profile).values({ userId: u.id, username, avatarUrl: u.image ?? null, timezone: env.DEFAULT_TIMEZONE }).onConflictDoNothing();
          await db.insert(userLeague).values(TRACKS.map((track) => ({ userId: u.id, track, tier: 0 }))).onConflictDoNothing();
        },
      },
    },
  },
});

export type Session = typeof auth.$Infer.Session;
