import { OpenAPIHono } from "@hono/zod-openapi";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";
import { auth, type Session } from "./auth.ts";
import { trustedOrigins } from "./env.ts";
import { cardRoutes } from "./routes/cards.ts";
import { meRoutes } from "./routes/me.ts";
import { questionRoutes } from "./routes/questions.ts";
import { writingRoutes } from "./routes/writing.ts";
import { leaderboardRoutes } from "./routes/leaderboard.ts";
import { historyRoutes } from "./routes/history.ts";
import { statsRoutes } from "./routes/stats.ts";
import { mockRoutes } from "./routes/mock.ts";
import { vocabRoutes } from "./routes/vocab.ts";

export type AppEnv = { Variables: { user: Session["user"]; session: Session["session"] } };

export const app = new OpenAPIHono<AppEnv>();
app.use("*", logger());
app.use("/api/*", cors({ origin: trustedOrigins, credentials: true, allowHeaders: ["Content-Type", "Authorization"], allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"] }));

app.get("/health", (c) => c.json({ ok: true }));

// Better Auth: sign up / sign in / sign out / Google
app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

// Everything under /api/v1 needs a session (PRD)
const v1 = new OpenAPIHono<AppEnv>();
v1.use("*", async (c, next) => {
  if (c.req.path.endsWith("/openapi.json")) return next();
  const s = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!s) return c.json({ error: "unauthorized" }, 401);
  c.set("user", s.user);
  c.set("session", s.session);
  await next();
});
v1.route("/", meRoutes);
v1.route("/", vocabRoutes);
v1.route("/", cardRoutes);
v1.route("/", questionRoutes);
v1.route("/", writingRoutes);
v1.route("/", leaderboardRoutes);
v1.route("/", statsRoutes);
v1.route("/", mockRoutes);
v1.route("/", historyRoutes); // after questionRoutes: /questions/{id} must not shadow /questions/next
v1.doc("/openapi.json", { openapi: "3.1.0", info: { title: "Arise API", version: "0.1.0" } });
app.route("/api/v1", v1);

app.notFound((c) => c.json({ error: "not_found" }, 404));
app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status); // e.g. 400 malformed JSON
  console.error(err);
  return c.json({ error: "internal_error" }, 500);
});
