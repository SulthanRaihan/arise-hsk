import { serve } from "@hono/node-server";
import { app } from "./app.ts";
import { env } from "./env.ts";

serve({ fetch: app.fetch, port: env.API_PORT }, (info) => {
  console.log(`Arise API on http://localhost:${info.port}  (docs: /api/v1/openapi.json)`);
});
