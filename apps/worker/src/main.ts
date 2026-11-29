/**
 * The worker process (PRD "Antrian job"): grades writing from the pg-boss queue and refills the reading
 * bank every night. All Claude / Ollama calls happen here, never in the API.
 *
 *   pnpm --filter @arise/worker dev
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PgBoss } from "pg-boss";
import { createDb, settlePreviousWeek } from "@arise/db";
import { QUEUES } from "@arise/shared";
import { gradeSubmission } from "./writing/grade.ts";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const db = createDb(url);
const boss = new PgBoss({ connectionString: url });
boss.on("error", (e) => console.error("pg-boss", e));
await boss.start();
await boss.createQueue(QUEUES.gradeWriting, { retryLimit: 1, retryDelay: 5, expireInSeconds: 300 });
await boss.createQueue(QUEUES.generateBank, { retryLimit: 0, expireInSeconds: 3 * 3600 });

await boss.work<{ submissionId: string }>(QUEUES.gradeWriting, { batchSize: 1 }, async ([job]) => {
  if (job) await gradeSubmission(db, job.data.submissionId);
});

// nightly bank refill (owner's claude -p, a limited batch), 03:00 Asia/Shanghai
await boss.schedule(QUEUES.generateBank, process.env.BANK_CRON ?? "0 3 * * *", { count: Number(process.env.BANK_COUNT ?? 4) }, { tz: process.env.DEFAULT_TIMEZONE ?? "Asia/Shanghai" });
await boss.work<{ count?: number; category?: string }>(QUEUES.generateBank, { batchSize: 1 }, async ([job]) => {
  const args = ["--import", "tsx", fileURLToPath(new URL("./generate.ts", import.meta.url)), "--category", job?.data.category ?? "all", "--count", String(job?.data.count ?? 4)];
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, args, { stdio: "inherit", env: process.env });
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`generate exited ${code}`))));
  });
});

// weekly leagues: close last week every Monday 00:00, and on start in case the worker was down then
const tz = process.env.DEFAULT_TIMEZONE ?? "Asia/Shanghai";
await boss.createQueue(QUEUES.settleLeague, { retryLimit: 3, retryDelay: 60 });
await boss.schedule(QUEUES.settleLeague, "0 0 * * 1", {}, { tz });
await boss.work(QUEUES.settleLeague, { batchSize: 1 }, async () => { console.log("league", await settlePreviousWeek(db, tz)); });
console.log("league catch-up", await settlePreviousWeek(db, tz));

console.log("worker ready: grading writing, nightly bank refill, weekly leagues");
const stop = async () => { await boss.stop({ graceful: true, timeout: 30_000 }); await db.$client.end(); process.exit(0); };
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
