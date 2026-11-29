import { z } from "zod";

const Env = z.object({
  DATABASE_URL: z.string().url(),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET: generate one with `openssl rand -base64 32`"),
  BETTER_AUTH_URL: z.string().url(),
  TRUSTED_ORIGINS: z.string().default("http://localhost:3000"),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  OWNER_EMAIL: z.string().optional(),
  OLLAMA_URL: z.string().optional(), // OpenAI-compatible base URL, e.g. http://ollama:11434/v1
  DEFAULT_TIMEZONE: z.string().default("Asia/Shanghai"),
  API_PORT: z.coerce.number().default(8787),
});

export const env = Env.parse(process.env);
export const trustedOrigins = env.TRUSTED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);

/** the provider is chosen here, from the account, never from client input (PRD) */
export function graderFor(email: string): "claude-cli" | "ollama" | "none" {
  if (env.OWNER_EMAIL && email.toLowerCase() === env.OWNER_EMAIL.toLowerCase()) return "claude-cli";
  return env.OLLAMA_URL ? "ollama" : "none";
}
