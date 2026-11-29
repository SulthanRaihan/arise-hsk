import { z } from "zod";

const Env = z.object({
  DATABASE_URL: z.string().url(),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET: generate one with `openssl rand -base64 32`"),
  BETTER_AUTH_URL: z.string().url(),
  TRUSTED_ORIGINS: z.string().default("http://localhost:3000"),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  OWNER_EMAIL: z.string().optional(),
  DEFAULT_TIMEZONE: z.string().default("Asia/Shanghai"),
  API_PORT: z.coerce.number().default(8787),
});

export const env = Env.parse(process.env);
export const trustedOrigins = env.TRUSTED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);
