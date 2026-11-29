/**
 * Picture-writing questions (PRD F5, 65–69 看图，用词造句): one Unsplash photo + one HSK 4 word.
 *
 *   pnpm bank:pictures --count 10
 *
 * 1. Claude picks words that can be photographed and writes an English search query for each.
 * 2. Unsplash search (needs UNSPLASH_ACCESS_KEY; demo apps allow 50 requests/hour).
 * 3. Claude checks that the word fits the photo and writes an example sentence. Misfits are dropped.
 * Photos are hotlinked from Unsplash with photographer credit, and the download endpoint is pinged, as the
 * Unsplash API guidelines require.
 */
import { parseArgs } from "node:util";
import { eq, sql } from "drizzle-orm";
import { createDb, question, vocab } from "@arise/db";
import type { PictureKey, PicturePayload } from "@arise/shared";
import { ClaudeCliProvider } from "./llm.ts";

const { values: opt } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== "--"),
  options: { count: { type: "string", default: "10" }, model: { type: "string", default: "sonnet" }, dry: { type: "boolean", default: false } },
});
const KEY = process.env.UNSPLASH_ACCESS_KEY;
if (!KEY) {
  console.error("UNSPLASH_ACCESS_KEY is empty. Create a free app at https://unsplash.com/developers and put its Access Key in .env.");
  process.exit(1);
}
const UTM = "utm_source=arise_hsk&utm_medium=referral";
const want = Number(opt.count);
const db = createDb();
const llm = new ClaudeCliProvider(opt.model);
let cost = 0;

type Photo = {
  id: string; alt_description: string | null; description: string | null; color: string | null;
  urls: { regular: string; small: string }; links: { html: string; download_location: string };
  user: { name: string; links: { html: string } };
};

async function unsplash<T>(path: string): Promise<T> {
  const res = await fetch(`https://api.unsplash.com${path}`, { headers: { Authorization: `Client-ID ${KEY}`, "Accept-Version": "v1" } });
  if (!res.ok) throw new Error(`Unsplash ${res.status}: ${(await res.text()).slice(0, 160)}`);
  return res.json() as Promise<T>;
}

// words and photos already in the bank are not used again
const used = await db.select({ payload: question.payload }).from(question).where(eq(question.category, "writing_picture"));
const usedWords = new Set(used.map((u) => (u.payload as PicturePayload).word.id));
const usedPhotos = new Set(used.map((u) => (u.payload as PicturePayload).image.photoUrl));
const pool = (await db.select({ id: vocab.id, hanzi: vocab.hanzi, pinyin: vocab.pinyin, meaningId: vocab.meaningId, meaningEn: vocab.meaningEn })
  .from(vocab).where(sql`${vocab.hskLevel} = 4 and ${vocab.meaningId} is not null`).orderBy(sql`random()`).limit(want * 6))
  .filter((w) => !usedWords.has(w.id));

// 1. which words can be photographed, and how to search for them
const pick = await llm.json(
  `Dari daftar kata HSK 4 berikut, pilih paling banyak ${Math.ceil(want * 1.6)} kata yang bisa digambarkan dengan SATU foto sehari-hari yang jelas (benda, tempat, kegiatan, emosi yang terlihat, cuaca). Hindari kata abstrak/kata sambung.
Untuk tiap kata beri query pencarian foto bahasa Inggris 2–4 kata yang menggambarkan suasana di mana kata itu wajar dipakai dalam kalimat.
${pool.map((w) => `${w.id}: ${w.hanzi} (${w.meaningEn ?? w.meaningId})`).join("\n")}`,
  { type: "object", additionalProperties: false, required: ["items"], properties: { items: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "query"], properties: { id: { type: "integer" }, query: { type: "string" } } } } } },
);
cost += pick.cost;
const choices = ((pick.data as { items: { id: number; query: string }[] }).items ?? []).filter((c) => pool.some((w) => w.id === c.id));
console.log(`${choices.length} picturable words`);

// 2. one photo per word
const found: { word: (typeof pool)[number]; query: string; photo: Photo }[] = [];
for (const c of choices) {
  if (found.length >= Math.ceil(want * 1.3)) break;
  try {
    const r = await unsplash<{ results: Photo[] }>(`/search/photos?query=${encodeURIComponent(c.query)}&per_page=10&orientation=landscape&content_filter=high`);
    const photo = r.results.find((p) => (p.alt_description || p.description) && !usedPhotos.has(p.links.html));
    if (photo) { found.push({ word: pool.find((w) => w.id === c.id)!, query: c.query, photo }); usedPhotos.add(photo.links.html); }
  } catch (e) { console.log(`  ✗ ${c.query}: ${(e as Error).message}`); break; }
}
console.log(`${found.length} photos found`);

// 3. does the word fit the photo? example sentence
const check = await llm.json(
  `Untuk tiap pasangan (kata HSK 4, deskripsi foto) tentukan apakah pelajar bisa menulis satu kalimat wajar tentang foto itu memakai kata tersebut (fits). Jika fits, tulis:
- scene: deskripsi singkat isi foto dalam bahasa Indonesia (dipakai guru untuk menilai),
- sample: satu kalimat contoh HSK 4 (10–25 karakter, tanda baca Mandarin) tentang foto yang memakai kata itu persis,
- samplePinyin: pinyin bertanda nada, sampleTranslation: terjemahan Indonesia.
${found.map((f, i) => `${i}: ${f.word.hanzi} (${f.word.meaningId}) | foto: ${f.photo.alt_description ?? f.photo.description}`).join("\n")}`,
  { type: "object", additionalProperties: false, required: ["items"], properties: { items: { type: "array", items: { type: "object", additionalProperties: false, required: ["index", "fits", "scene", "sample", "samplePinyin", "sampleTranslation"], properties: { index: { type: "integer" }, fits: { type: "boolean" }, scene: { type: "string" }, sample: { type: "string" }, samplePinyin: { type: "string" }, sampleTranslation: { type: "string" } } } } } },
);
cost += check.cost;

let saved = 0;
for (const r of (check.data as { items: { index: number; fits: boolean; scene: string; sample: string; samplePinyin: string; sampleTranslation: string }[] }).items) {
  const f = found[r.index];
  if (!f || !r.fits || !r.sample.includes(f.word.hanzi) || saved >= want) continue;
  const p = f.photo;
  const payload: PicturePayload = {
    word: { id: f.word.id, hanzi: f.word.hanzi, pinyin: f.word.pinyin, meaning: f.word.meaningId ?? f.word.meaningEn ?? "" },
    image: {
      url: p.urls.regular, thumb: p.urls.small, alt: p.alt_description ?? p.description ?? "", color: p.color,
      author: p.user.name, authorUrl: `${p.user.links.html}?${UTM}`, photoUrl: `${p.links.html}?${UTM}`,
    },
  };
  const answerKey: PictureKey = { sample: r.sample.replace(/[,?!;:]/g, (c) => ({ ",": "，", "?": "？", "!": "！", ";": "；", ":": "：" })[c]!), samplePinyin: r.samplePinyin, sampleTranslation: r.sampleTranslation, scene: r.scene };
  console.log(`  ✓ ${f.word.hanzi} — ${r.sample}`);
  if (opt.dry) { saved++; continue; }
  await db.insert(question).values({ category: "writing_picture", payload, answerKey, itemCount: 1, vocabIds: [f.word.id], sourceModel: llm.name });
  await unsplash(p.links.download_location.replace("https://api.unsplash.com", "")).catch(() => {}); // required by the API guidelines
  saved++;
}
console.log(`saved ${saved} picture questions · API-equivalent estimate ~$${cost.toFixed(2)} (not a charge on a Pro login)`);
await db.$client.end();
