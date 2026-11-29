/**
 * Seed HSK 1–4 vocabulary.
 *  - words:    hsk-3.0-vocabulary-dataset (HSK syllabus Nov 2025), pinned commit, downloaded at seed time
 *              (the syllabus content belongs to CLEC; it is not copied into this repo)
 *  - English:  CC-CEDICT (CC BY-SA 4.0, https://cc-cedict.org) matched on hanzi + pinyin
 *  - Indonesian meanings + example sentences: filled later by a separate one-off generation step
 * Re-runnable: upserts by syllabus id and never overwrites meaning_id / lesson / image_query.
 */
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { sql } from "drizzle-orm";
import { createDb, vocab } from "../src/index.ts";
import { numberedToMarked, normalizePinyin } from "./pinyin.ts";

config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });

const DATASET_COMMIT = "6859875bf3ba3b7209dee3b23171f893f7493776";
const DATASET = (lvl: number) =>
  `https://raw.githubusercontent.com/uranbekanarbaev/hsk-3.0-vocabulary-dataset/${DATASET_COMMIT}/data/by-level/hsk-${lvl}.json`;
const CEDICT = "https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz";
const LEVELS = [1, 2, 3, 4];
const CACHE = fileURLToPath(new URL("../.cache/", import.meta.url));

type Entry = { id: number; level: string; hanzi: string; pinyin: string; part_of_speech: string | null; homograph: number | string | null };

async function cached(name: string, url: string): Promise<Buffer> {
  const file = CACHE + name;
  if (existsSync(file)) return readFile(file);
  console.log(`downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await mkdir(CACHE, { recursive: true });
  await writeFile(file, buf);
  return buf;
}

/** simplified → [{ pinyin (normalized, tone marks), glosses }] */
async function loadCedict() {
  const text = gunzipSync(await cached("cedict.txt.gz", CEDICT)).toString("utf8");
  const map = new Map<string, { py: string; glosses: string[] }[]>();
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^\S+ (\S+) \[([^\]]+)\] \/(.+)\/\s*$/);
    if (!m) continue;
    const [, simp, py, defs] = m as unknown as [string, string, string, string];
    const glosses = defs.split("/").filter((g) => g && !/^(old variant|CL:|see also|surname )/i.test(g));
    if (!glosses.length) continue;
    const list = map.get(simp) ?? [];
    list.push({ py: normalizePinyin(numberedToMarked(py)), glosses });
    map.set(simp, list);
  }
  return map;
}

type Cedict = Awaited<ReturnType<typeof loadCedict>>;

/** "erhua variant of 幹活|干活[gan4 huo2]" → glosses of 干活; "交警 (abbr. for 交通警察[jiao1…])" → "交通警察" */
function resolveGlosses(cedict: Cedict, glosses: string[], depth = 0): string[] {
  return glosses.flatMap((g) => {
    const ref = g.match(/^(?:erhua |old )?variant of (?:[^|\[\s]+\|)?([^\[\s]+)\[/i);
    if (ref) {
      const target = cedict.get(ref[1]!)?.[0];
      return target && depth < 2 ? resolveGlosses(cedict, target.glosses, depth + 1) : [];
    }
    return [g.replace(/(?:[^\s|\[(]+\|)?([^\s|\[(]+)\[[^\]]+\]/g, "$1")];
  });
}

function englishFor(cedict: Cedict, hanzi: string, pinyin: string) {
  const cands = cedict.get(hanzi);
  if (!cands) return null;
  const want = normalizePinyin(pinyin);
  const exact = cands.filter((c) => c.py === want);
  // Prefer the reading that matches the syllabus; otherwise the first entry
  const pick = exact.length ? exact : cands.slice(0, 1);
  const out = [...new Set(resolveGlosses(cedict, pick.flatMap((c) => c.glosses)))].slice(0, 4).join("; ");
  return out || null;
}

const db = createDb();
const cedict = await loadCedict();
let matched = 0;
const rows = [];
for (const lvl of LEVELS) {
  const list: Entry[] = JSON.parse((await cached(`hsk-${lvl}.json`, DATASET(lvl))).toString("utf8"));
  for (const e of list) {
    const meaningEn = englishFor(cedict, e.hanzi, e.pinyin);
    if (meaningEn) matched++;
    rows.push({
      id: e.id,
      hanzi: e.hanzi,
      homograph: e.homograph == null || e.homograph === "" ? null : Number(e.homograph),
      pinyin: e.pinyin,
      pos: e.part_of_speech || null,
      meaningEn,
      hskLevel: Number(String(e.level).split("-")[0]),
    });
  }
}

for (let i = 0; i < rows.length; i += 500) {
  await db.insert(vocab).values(rows.slice(i, i + 500)).onConflictDoUpdate({
    target: vocab.id,
    set: {
      hanzi: sql`excluded.hanzi`, homograph: sql`excluded.homograph`, pinyin: sql`excluded.pinyin`,
      pos: sql`excluded.pos`, hskLevel: sql`excluded.hsk_level`,
      meaningEn: sql`coalesce(excluded.meaning_en, ${vocab.meaningEn})`,
    },
  });
}

const byLevel = await db.execute(sql`select hsk_level, count(*)::int n, count(meaning_en)::int with_en from vocab group by 1 order by 1`);
console.log(`seeded ${rows.length} words (${matched} with an English gloss)`);
console.table(byLevel);
await db.$client.end();
