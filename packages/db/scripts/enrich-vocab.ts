/**
 * One-off content generation (PRD: "contoh kalimat statis, diisi saat seeding"):
 * Indonesian meaning, a concise English meaning, 2 example sentences and a usage note per word,
 * written by the OWNER's own `claude -p` login (content for the owner's app — never on behalf of
 * other users). Results are validated, then stored statically in vocab / vocab_example.
 *
 *   pnpm db:enrich                    # all HSK 4 words still missing content
 *   pnpm db:enrich --limit 20         # trial run
 *   pnpm db:enrich --ids 1001,1385    # specific words (re-generates them)
 *   options: --level 4 --batch 20 --concurrency 3 --model sonnet --force
 *
 * Re-runnable: by default it only processes words without an Indonesian meaning or examples.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { config } from "dotenv";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { createDb, vocab, vocabExample } from "../src/index.ts";

config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });

const { values: opt } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== "--"), // pnpm forwards a literal "--"
  options: {
    level: { type: "string", default: "4" },
    limit: { type: "string" },
    ids: { type: "string" },
    batch: { type: "string", default: "20" },
    concurrency: { type: "string", default: "3" },
    model: { type: "string", default: "sonnet" },
    force: { type: "boolean", default: false },
  },
});

/* ---------------- what Claude must return ---------------- */
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "meaning_id", "meaning_en", "usage_note", "examples"],
        properties: {
          id: { type: "integer" },
          meaning_id: { type: "string" },
          meaning_en: { type: "string" },
          usage_note: { type: "string" },
          examples: {
            type: "array", minItems: 2, maxItems: 2,
            items: {
              type: "object", additionalProperties: false, required: ["zh", "pinyin", "translation_id"],
              properties: { zh: { type: "string" }, pinyin: { type: "string" }, translation_id: { type: "string" } },
            },
          },
        },
      },
    },
  },
};

const Item = z.object({
  id: z.number().int(),
  meaning_id: z.string().trim().min(1).max(120),
  meaning_en: z.string().trim().min(1).max(120),
  usage_note: z.string().trim().max(240),
  examples: z.array(z.object({
    zh: z.string().trim().min(4).max(40),
    pinyin: z.string().trim().min(2).max(200),
    translation_id: z.string().trim().min(2).max(240),
  })).length(2),
});
type Item = z.infer<typeof Item>;
type Word = { id: number; hanzi: string; pinyin: string; pos: string | null };

function prompt(words: Word[]) {
  return `Kamu menyusun materi flashcard HSK 4 (HSK 3.0, silabus 2025) untuk pelajar Indonesia.
Untuk SETIAP kata di daftar JSON di bawah, isi:
1. meaning_id: arti bahasa Indonesia yang singkat dan tepat untuk bacaan (pinyin) dan jenis kata yang diberikan. 1–3 arti, dipisah "; ". Huruf kecil, tanpa penjelasan panjang.
2. meaning_en: arti bahasa Inggris yang ringkas untuk bacaan yang sama, 1–3 arti dipisah "; ".
3. examples: tepat 2 kalimat contoh yang alami dan berguna sehari-hari.
   - zh: hanzi sederhana, 8–22 karakter, WAJIB memuat kata itu persis seperti ditulis (termasuk 儿 bila ada). Kosakata lain sebisa mungkin HSK 1–4. Akhiri dengan tanda baca Mandarin (。？！).
   - pinyin: pinyin bertanda nada untuk seluruh kalimat, dipisah per kata, tanda baca ikut.
   - translation_id: terjemahan bahasa Indonesia yang natural (bukan kata per kata).
   Kedua kalimat harus memakai kata itu dengan arti yang sesuai pinyin yang diberikan, dan sebaiknya menunjukkan pemakaian yang berbeda.
4. usage_note: SATU kalimat singkat bahasa Indonesia tentang cara pakai, kolokasi umum, atau beda dengan kata yang mirip. Isi "" jika tidak ada yang penting.
Topik netral dan sopan. Kembalikan semua kata, dengan id yang sama persis.

${JSON.stringify(words)}`;
}

/** run the user's own `claude` CLI, with this process's Claude/Anthropic env vars removed */
function claude(text: string, model: string): Promise<{ items: unknown; cost: number }> {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC_)/.test(k)));
  // a short system prompt replaces Claude Code's large default one: same output, far fewer input tokens per call
  const args = ["-p", text, "--model", model, "--output-format", "json", "--json-schema", JSON.stringify(SCHEMA), "--tools", "",
    // don't load the user's MCP servers, skills, plugins or hooks: they would add ~150k tokens to every call
    "--strict-mcp-config", "--disable-slash-commands", "--setting-sources", "project",
    "--no-session-persistence", "--system-prompt", "You write accurate, concise Chinese (HSK) study material for Indonesian learners. Reply only through the required JSON."];
  return new Promise((resolve, reject) => {
    const child = spawn("claude", args, { env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    const timer = setTimeout(() => child.kill("SIGTERM"), 8 * 60_000);
    child.on("close", (code) => {
      clearTimeout(timer);
      try {
        const res = JSON.parse(out);
        if (res.is_error) return reject(new Error(String(res.result ?? "claude error")));
        if (!res.structured_output) return reject(new Error("no structured_output"));
        const u = res.usage ?? {};
        if (process.env.ENRICH_DEBUG) console.log("usage", { in: u.input_tokens, cacheWrite: u.cache_creation_input_tokens, cacheRead: u.cache_read_input_tokens, out: u.output_tokens });
        resolve({ items: res.structured_output.items, cost: Number(res.total_cost_usd ?? 0) });
      } catch {
        reject(new Error(`claude exited ${code}: ${(err || out).slice(0, 300)}`));
      }
    });
  });
}

/** Chinese sentences use full-width punctuation: , ? ! ; : → ， ？ ！ ； ： */
const toFullWidthPunct = (s: string) => s.replace(/[,?!;:]/g, (c) => ({ ",": "，", "?": "？", "!": "！", ";": "；", ":": "：" })[c]!);

function check(w: Word, raw: unknown): Item | string {
  const p = Item.safeParse(raw);
  if (!p.success) return p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
  const bad = p.data.examples.find((e) => !e.zh.includes(w.hanzi));
  if (bad) return `example does not contain ${w.hanzi}: ${bad.zh}`;
  if (/[a-z]/i.test(p.data.examples.map((e) => e.zh).join(""))) return "latin letters in a Chinese sentence";
  return p.data;
}

/* ---------------- main ---------------- */
const db = createDb();
const level = Number(opt.level);
const ids = opt.ids?.split(",").map(Number).filter(Boolean);
const missing = or(isNull(vocab.meaningId), sql`not exists (select 1 from vocab_example e where e.vocab_id = ${vocab.id})`);
const where = ids?.length ? inArray(vocab.id, ids) : opt.force ? eq(vocab.hskLevel, level) : and(eq(vocab.hskLevel, level), missing);
let words: Word[] = await db.select({ id: vocab.id, hanzi: vocab.hanzi, pinyin: vocab.pinyin, pos: vocab.pos }).from(vocab).where(where).orderBy(asc(vocab.id));
if (opt.limit) words = words.slice(0, Number(opt.limit));

const size = Number(opt.batch), conc = Number(opt.concurrency);
const batches: Word[][] = [];
for (let i = 0; i < words.length; i += size) batches.push(words.slice(i, i + size));
console.log(`${words.length} words → ${batches.length} batches of ≤${size}, ${conc} in parallel, model ${opt.model}`);

let saved = 0, cost = 0, done = 0;
const failed: { id: number; hanzi: string; why: string }[] = [];
const started = Date.now();

async function runBatch(batch: Word[], label: string) {
  const t0 = Date.now();
  let items: unknown[] = [];
  try {
    const r = await claude(prompt(batch), opt.model!);
    cost += r.cost;
    items = Array.isArray(r.items) ? r.items : [];
  } catch (e) {
    batch.forEach((w) => failed.push({ id: w.id, hanzi: w.hanzi, why: (e as Error).message }));
    console.log(`${label} ✗ ${(e as Error).message}`);
    return;
  }
  const byId = new Map(items.map((it) => [(it as { id?: number }).id, it]));
  const good: [Word, Item][] = [];
  for (const w of batch) {
    const res = check(w, byId.get(w.id));
    if (typeof res === "string") failed.push({ id: w.id, hanzi: w.hanzi, why: res });
    else good.push([w, res]);
  }
  await db.transaction(async (tx) => {
    for (const [w, it] of good) {
      await tx.update(vocab).set({ meaningId: it.meaning_id, meaningEn: it.meaning_en }).where(eq(vocab.id, w.id));
      await tx.delete(vocabExample).where(eq(vocabExample.vocabId, w.id));
      await tx.insert(vocabExample).values(it.examples.map((e, i) => ({
        vocabId: w.id, sort: i, zh: toFullWidthPunct(e.zh), pinyin: e.pinyin, translationId: e.translation_id,
        usageNote: i === 0 && it.usage_note ? it.usage_note : null,
      })));
    }
  });
  saved += good.length;
  done++;
  console.log(`${label} ✓ ${good.length}/${batch.length} saved (${Math.round((Date.now() - t0) / 1000)}s) · total ${saved}/${words.length} · ~$${cost.toFixed(2)} API-equivalent`);
}

// simple worker pool
let next = 0;
await Promise.all(Array.from({ length: Math.min(conc, batches.length) }, async () => {
  while (next < batches.length) {
    const i = next++;
    await runBatch(batches[i]!, `batch ${i + 1}/${batches.length}`);
  }
}));

// one retry round for words that failed validation or whose batch failed
if (failed.length && !ids) {
  const retry = words.filter((w) => failed.some((f) => f.id === w.id));
  failed.length = 0;
  console.log(`retrying ${retry.length} words…`);
  for (let i = 0; i < retry.length; i += size) await runBatch(retry.slice(i, i + size), `retry ${i / size + 1}`);
}

console.log(`\ndone in ${Math.round((Date.now() - started) / 1000)}s: ${saved} saved, ${failed.length} failed, API-equivalent estimate ~$${cost.toFixed(2)} (not a charge on a Pro login)`);
if (failed.length) console.table(failed.slice(0, 30));
await db.$client.end();
