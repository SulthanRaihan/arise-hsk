/**
 * Links vocabulary to New HSK Course 4A lessons (data/hsk4a-lessons.ts).
 * Words beyond the syllabus (`*`) that aren't in the vocab table are added with hsk_level 0
 * ("di luar silabus") and ids from 90001, so the lesson decks are complete; run `pnpm db:enrich --level 0`
 * afterwards to give them Indonesian meanings and examples.
 *
 *   pnpm db:lessons          # write
 *   pnpm db:lessons --dry    # only report matches
 */
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { eq, sql } from "drizzle-orm";
import { BOOK, parseLessons } from "../data/hsk4a-lessons.ts";
import { createDb, vocab, vocabLesson } from "../src/index.ts";

config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });
const dry = process.argv.includes("--dry");

const norm = (p: string) => p.normalize("NFC").toLowerCase().replace(/[\s'’·-]/g, "");
const db = createDb();
const all = await db.select({ id: vocab.id, hanzi: vocab.hanzi, pinyin: vocab.pinyin, level: vocab.hskLevel }).from(vocab);
const byHanzi = new Map<string, typeof all>();
for (const v of all) byHanzi.set(v.hanzi, [...(byHanzi.get(v.hanzi) ?? []), v]);

const words = parseLessons();
const links: { vocabId: number; book: string; lesson: number }[] = [];
const added: { id: number; hanzi: string; pinyin: string }[] = [];
const report: string[] = [];
let nextExtra = Math.max(90000, ...all.filter((v) => v.id > 90000).map((v) => v.id)) + 1;

for (const w of words) {
  const cands = byHanzi.get(w.hanzi) ?? [];
  // same reading first, then HSK 4 before other levels
  const rank = (v: (typeof all)[number]) => (norm(v.pinyin) === norm(w.pinyin) ? 0 : 10) + (v.level === 4 ? 0 : v.level === 0 ? 1 : 2);
  let hit = [...cands].sort((a, b) => rank(a) - rank(b))[0];
  if (hit && norm(hit.pinyin) !== norm(w.pinyin)) report.push(`reading differs: ${w.hanzi} book ${w.pinyin} ≠ db ${hit.pinyin} (#${hit.id}, HSK ${hit.level})`);
  if (!hit) {
    const id = nextExtra++;
    added.push({ id, hanzi: w.hanzi, pinyin: w.pinyin });
    hit = { id, hanzi: w.hanzi, pinyin: w.pinyin, level: 0 };
    if (!w.beyond) report.push(`not in syllabus data, added: ${w.hanzi} ${w.pinyin}`);
  } else if (hit.level !== 4) report.push(`HSK ${hit.level || "luar silabus"}: ${w.hanzi} (#${hit.id})`);
  for (const lesson of w.lessons) links.push({ vocabId: hit.id, book: BOOK, lesson });
}

console.log(`${words.length} words → ${links.length} lesson links, ${added.length} words added as "luar silabus"`);
report.forEach((r) => console.log("  " + r));

if (!dry) {
  await db.transaction(async (tx) => {
    if (added.length) await tx.insert(vocab).values(added.map((a) => ({ ...a, hskLevel: 0 }))).onConflictDoNothing();
    await tx.delete(vocabLesson).where(eq(vocabLesson.book, BOOK));
    await tx.insert(vocabLesson).values(links).onConflictDoNothing();
  });
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(vocabLesson);
  console.log(`saved. vocab_lesson rows: ${n}`);
}
await db.$client.end();
