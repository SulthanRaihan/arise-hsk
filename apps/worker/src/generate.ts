/**
 * Fill the reading question bank (PRD "Generator & bank soal"). Run by the owner/admin, never by a user
 * request:
 *
 *   pnpm bank:generate --category reading_p2_short --count 10
 *   pnpm bank:generate --category all --count 6          # every reading category
 *   options: --batch 4 (questions per Claude call) --model sonnet --dry (check only, save nothing)
 *
 * Quality path for every question: zod shape → structure + length checks → HSK 1–4 vocabulary check →
 * blind solve (Claude answers without the key; any disagreement or doubt = rejected). Rejected questions
 * are retried up to 3 rounds, with the reasons fed back into the prompt.
 */
import { parseArgs } from "node:util";
import { and, eq, gte, sql } from "drizzle-orm";
import { createDb, question, userCard, vocab } from "@arise/db";
import { OBJECTIVE_CATEGORIES, type ReadingCategory } from "@arise/shared";
import { ClaudeCliProvider } from "./llm.ts";
import { build, type Built, rawSchema } from "./reading/build.ts";
import { hsk4Ids, makeLexicon, segment } from "./reading/level.ts";
import { generatePrompt, render, SOLVE_SCHEMA, solvePrompt, type TargetWord } from "./reading/prompts.ts";

const { values: opt } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== "--"),
  options: {
    category: { type: "string", default: "all" },
    count: { type: "string", default: "5" },
    batch: { type: "string" },
    model: { type: "string", default: "sonnet" },
    dry: { type: "boolean", default: false },
  },
});

const BATCH: Record<ReadingCategory, number> = {
  reading_p1_sentence: 3, reading_p1_dialog: 3, reading_p2_short: 6, reading_p2_long: 4, reading_p3: 4,
  listening_p1: 6, listening_p2: 4,
};
const ROUNDS = 3;

const categories: ReadingCategory[] = opt.category === "all"
  ? [...OBJECTIVE_CATEGORIES]
  : opt.category!.split(",").map((c) => {
      if (!(OBJECTIVE_CATEGORIES as readonly string[]).includes(c)) throw new Error(`unknown category ${c}; use one of ${OBJECTIVE_CATEGORIES.join(", ")} or all`);
      return c as ReadingCategory;
    });

const db = createDb();
const llm = new ClaudeCliProvider(opt.model);
const lex = makeLexicon(await db.select({ id: vocab.id, hanzi: vocab.hanzi, hskLevel: vocab.hskLevel }).from(vocab));
const hsk4 = await db.select({ id: vocab.id, hanzi: vocab.hanzi, pinyin: vocab.pinyin, meaningId: vocab.meaningId, meaningEn: vocab.meaningEn })
  .from(vocab).where(eq(vocab.hskLevel, 4));
// words people are learning right now (last 14 days) get picked more often as targets
const learning = new Set((await db.selectDistinct({ id: userCard.vocabId }).from(userCard)
  .where(gte(userCard.lastReviewAt, new Date(Date.now() - 14 * 864e5)))).map((r) => r.id));

function targets(n = 12): TargetWord[] {
  const pool = [...hsk4].sort(() => Math.random() - 0.5);
  const hot = pool.filter((w) => learning.has(w.id)).slice(0, Math.ceil(n / 2));
  const rest = pool.filter((w) => !hot.includes(w)).slice(0, n - hot.length);
  return [...hot, ...rest].map((w) => ({ hanzi: w.hanzi, pinyin: w.pinyin, meaning: w.meaningId ?? w.meaningEn ?? "" }));
}

let cost = 0;
const log = (s: string) => console.log(s);

async function runCategory(category: ReadingCategory, want: number) {
  const batch = Number(opt.batch ?? BATCH[category]);
  const saved: { b: Built; vocabIds: number[] }[] = [];
  const avoid: string[] = [];
  const seenText = new Set<string>();
  let rejected = 0;

  // enough rounds for the requested amount, plus up to 3 retry rounds for rejected questions (PRD)
  const rounds = Math.ceil(want / batch) + ROUNDS;
  for (let round = 1; round <= rounds && saved.length < want; round++) {
    const need = want - saved.length;
    const n = Math.min(batch, need + (round > 1 ? 1 : 0)); // ask a little extra on retries
    log(`  ${category} round ${round}: asking for ${n}`);
    let raws: unknown[] = [];
    try {
      const r = await llm.json(generatePrompt(category, n, targets(), avoid), rawSchema(category, n));
      cost += r.cost;
      raws = (r.data as { items?: unknown[] }).items ?? [];
    } catch (e) { log(`    ✗ generate failed: ${(e as Error).message}`); continue; }

    // structure, length, vocabulary level
    const passing: { b: Built; vocabIds: number[] }[] = [];
    for (const raw of raws) {
      const res = build(category, raw);
      if (!res.ok) { rejected++; avoid.push(...res.problems); log(`    ✗ structure: ${res.problems.slice(0, 3).join(" | ")}`); continue; }
      const seg = segment(res.value.text, lex);
      const allowed = Math.max(1, Math.floor(seg.han * 0.02));
      if (seg.unknown.length > allowed) {
        rejected++;
        const why = `words outside HSK 1–4: ${[...new Set(seg.unknown)].join("")}`;
        avoid.push(why); log(`    ✗ level: ${why}`); continue;
      }
      const sig = res.value.text.slice(0, 24);
      if (seenText.has(sig)) { rejected++; log("    ✗ duplicate in this run"); continue; }
      seenText.add(sig);
      passing.push({ b: res.value, vocabIds: hsk4Ids(seg.found, lex) });
    }
    if (!passing.length) continue;

    // blind solve: a second, independent pass must reach exactly the key and see no ambiguity
    let solved: { id: number; answers: string[]; ambiguous: boolean; note: string }[] = [];
    try {
      const r = await llm.json(solvePrompt(passing.map((p, id) => ({ id, text: render(category, p.b.payload) }))), SOLVE_SCHEMA,
        { system: "You are a meticulous HSK exam candidate and reviewer. Reply only through the required JSON." });
      cost += r.cost;
      solved = (r.data as { results: typeof solved }).results;
    } catch (e) { log(`    ✗ blind solve failed: ${(e as Error).message}`); continue; }

    passing.forEach((p, id) => {
      const s = solved.find((x) => x.id === id);
      const key = p.b.answerKey.answers;
      const agree = s && s.answers.length === key.length && s.answers.every((a, i) => a === key[i]);
      if (!s || !agree || s.ambiguous) {
        rejected++;
        const why = !s ? "no blind-solve result" : s.ambiguous ? `ambiguous: ${s.note}` : `blind solve answered ${s.answers.join("")} but key is ${key.join("")}${s.note ? ` (${s.note})` : ""}`;
        avoid.push(why.slice(0, 160)); log(`    ✗ ${why.slice(0, 160)}`); return;
      }
      if (saved.length < want) {
        saved.push(p);
        log(`    ✓ ${p.b.topic}`);
        if (opt.dry) log(`${render(category, p.b.payload)}\n    kunci: ${key.join(" ")}\n    ${p.b.answerKey.explanations.join("\n    ")}\n`);
      }
    });
  }

  if (!opt.dry && saved.length) {
    await db.insert(question).values(saved.map(({ b, vocabIds }) => ({
      category, payload: b.payload, answerKey: b.answerKey, itemCount: b.itemCount, vocabIds, sourceModel: llm.name,
    })));
  }
  return { saved: saved.length, rejected };
}

const want = Number(opt.count);
const started = Date.now();
const summary: Record<string, { saved: number; rejected: number }> = {};
for (const c of categories) {
  log(`${c}: generating ${want}${opt.dry ? " (dry run)" : ""}`);
  summary[c] = await runCategory(c, want);
}
const bank = await db.select({ category: question.category, n: sql<number>`sum(${question.itemCount})::int`, q: sql<number>`count(*)::int` })
  .from(question).where(and(eq(question.status, "active"))).groupBy(question.category);
console.table(summary);
console.log("bank (active):", Object.fromEntries(bank.map((b) => [b.category, `${b.q} soal / ${b.n} item`])));
console.log(`done in ${Math.round((Date.now() - started) / 1000)}s · API-equivalent estimate ~$${cost.toFixed(2)} (not a charge on a Pro login)`);
await db.$client.end();
