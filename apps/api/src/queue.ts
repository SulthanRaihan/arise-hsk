import { PgBoss } from "pg-boss";
import { QUEUES } from "@arise/shared";
import { env } from "./env.ts";

/** pg-boss as a sender only: the worker runs maintenance, schedules and the handlers */
let boss: Promise<PgBoss> | null = null;
export function queue() {
  boss ??= (async () => {
    const b = new PgBoss({ connectionString: env.DATABASE_URL, supervise: false, schedule: false });
    b.on("error", (e) => console.error("pg-boss", e));
    await b.start();
    await b.createQueue(QUEUES.gradeWriting, { retryLimit: 1, retryDelay: 5, expireInSeconds: 300 });
    return b;
  })();
  return boss;
}
