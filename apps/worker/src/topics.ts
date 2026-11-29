/**
 * One-off: writing topics for paragraph practice, each with the HSK 4 words that fit it.
 * Written to packages/shared/src/writing-topics.ts (static data, committed).
 *
 *   pnpm --filter @arise/worker topics
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { createDb, vocab } from "@arise/db";
import { ClaudeCliProvider } from "./llm.ts";

const THEMES = [
  "kehidupan sehari-hari & rumah", "sekolah, kuliah & belajar bahasa", "kerja, kantor & karier",
  "belanja, uang & bank", "makanan, restoran & memasak", "kesehatan, rumah sakit & olahraga",
  "perjalanan, transportasi & cuaca", "keluarga, teman & perasaan", "teknologi, internet & media",
  "budaya Tiongkok, kota & lingkungan",
];

const db = createDb();
const llm = new ClaudeCliProvider("sonnet");
const words = await db.select({ id: vocab.id, hanzi: vocab.hanzi, meaningId: vocab.meaningId }).from(vocab).where(eq(vocab.hskLevel, 4));
const byHanzi = new Map(words.map((w) => [w.hanzi, w.id]));
const list = words.map((w) => `${w.hanzi} ${w.meaningId ?? ""}`).join("\n");

const SCHEMA = {
  type: "object", additionalProperties: false, required: ["topics"],
  properties: { topics: { type: "array", items: { type: "object", additionalProperties: false, required: ["zh", "id", "words"], properties: { zh: { type: "string" }, id: { type: "string" }, words: { type: "array", items: { type: "string" } } } } } },
};

const out: { zh: string; id: string; words: number[] }[] = [];
let cost = 0;
for (const theme of THEMES) {
  const r = await llm.json(`Buat 10 topik menulis paragraf untuk pelajar HSK 4 dalam tema: ${theme}.
- zh: judul topik bahasa Mandarin singkat (3–8 karakter), gaya soal HSK (mis. 我的周末, 第一次坐高铁, 怎样保持健康). Topik konkret dan beragam, tidak mengulang topik umum yang sama.
- id: terjemahan judul dalam bahasa Indonesia.
- words: 16–20 kata dari DAFTAR HSK 4 di bawah (tulis hanzi persis seperti di daftar) yang wajar dipakai saat menulis tentang topik itu. Campur kata benda, kata kerja, kata sifat, dan kata keterangan/sambung.
Sudah ada topik: ${out.map((t) => t.zh).join("、") || "(belum ada)"}. Jangan duplikat.

DAFTAR HSK 4:
${list}`, SCHEMA);
  cost += r.cost;
  for (const t of (r.data as { topics: { zh: string; id: string; words: string[] }[] }).topics) {
    const ids = [...new Set(t.words.map((w) => byHanzi.get(w.trim())).filter((x): x is number => !!x))];
    if (ids.length < 10 || out.some((o) => o.zh === t.zh)) { console.log(`  skip ${t.zh} (${ids.length} known words)`); continue; }
    out.push({ zh: t.zh.trim(), id: t.id.trim(), words: ids });
  }
  console.log(`${theme}: ${out.length} topics so far`);
}

const file = fileURLToPath(new URL("../../../packages/shared/src/writing-topics.ts", import.meta.url));
writeFileSync(file, `/**
 * Paragraph-practice topics (PRD F3), each with the HSK 4 vocab ids that fit it. Generated once by
 * apps/worker/src/topics.ts with the owner's claude -p; edit freely.
 */
export const TOPICS: { zh: string; id: string; words: number[] }[] = ${JSON.stringify(out, null, 0).replace(/\},\{/g, "},\n  {").replace(/^\[/, "[\n  ").replace(/\]$/, ",\n]")};
`);
const used = new Set(out.flatMap((t) => t.words));
console.log(`${out.length} topics, ${used.size} distinct words · API-equivalent ~$${cost.toFixed(2)}`);
await db.$client.end();
