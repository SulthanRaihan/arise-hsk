/**
 * Stage 2 of writing grading (PRD "Penilaian writing ala Duolingo"). The provider comes from the
 * submission row, which the API set from the account (owner → claude -p, everyone else → Ollama).
 */
import { and, eq, gte } from "drizzle-orm";
import { type Db, markWeak, profile, question, recordActivity, writingSubmission } from "@arise/db";
import {
  diffChanges, ERROR_TYPES, hanCount, ParagraphGrade, PictureGrade, PictureKey, type PicturePayload, startOfLocalDay, type VocabSetPayload,
  verdict, type WritingCategory, xpForParagraph, xpForWritingPicture,
} from "@arise/shared";
import * as OpenCC from "opencc-js";
import { ClaudeCliProvider, type LLMProvider, OpenAICompatProvider } from "../llm.ts";

/** HSK uses simplified characters; small models sometimes drift into traditional (這/說/們) */
const toSimplified = OpenCC.Converter({ from: "t", to: "cn" });
const HANZI_RULE = "Semua hanzi WAJIB aksara sederhana (简体字), JANGAN aksara tradisional (繁體字).";

const s = { type: "string" } as const;
const int = (max: number) => ({ type: "integer", minimum: 0, maximum: max });
const obj = (props: Record<string, object>) => ({ type: "object", additionalProperties: false, required: Object.keys(props), properties: props });
const base = {
  score: int(100), corrected: s, correctedPinyin: s,
  errors: { type: "array", maxItems: 12, items: obj({ type: { type: "string", enum: [...ERROR_TYPES] }, wrong: s, right: s, note: s }) },
  tip: s, sample: s, samplePinyin: s, sampleTranslation: s,
};
const aspects = obj({ content: int(25), grammar: int(25), vocabulary: int(25), fluency: int(25) });
const SCHEMA: Record<WritingCategory, object> = {
  writing_picture: obj({ ...base, matchesPicture: { type: "boolean" } }),
  writing_vocab_set: obj({ ...base, aspects, misusedWords: { type: "array", items: s } }),
};
/** a small local model on a CPU is slow per token: ask only for the essentials (no pinyin, no sample) */
const { correctedPinyin: _cp, sample: _s, samplePinyin: _sp, sampleTranslation: _st, ...leanBase } = base;
const LEAN: Record<WritingCategory, object> = {
  writing_picture: obj({ ...leanBase, matchesPicture: { type: "boolean" } }),
  writing_vocab_set: obj({ ...leanBase, aspects }),
};

const LEAN_RULES = `Isi JSON:
- corrected: jawaban pelajar yang dibetulkan seminimal mungkin (salin apa adanya jika sudah benar).
- errors: hanya kesalahan nyata. wrong = potongan PERSIS dari jawaban pelajar, right = penggantinya, type = grammar | word_choice | word_order | wrong_char | punctuation, note = 1–2 kalimat BAHASA INDONESIA: kenapa salah dan aturan/pola yang benar (sebut polanya, mis. "A 的 B").
- tip: 1–2 kalimat tips praktis dalam BAHASA INDONESIA, boleh dengan contoh hanzi pendek.
- Kalimat yang sudah benar dan wajar JANGAN diubah atau dipendekkan; jangan menghapus kata wajib.
- Periksa kesalahan umum pelajar: 是 langsung di depan kata sifat (比赛是成功 → 比赛很成功), 每…都, 很 + kata sifat + 了, 的/地/得, posisi keterangan waktu/tempat sebelum kata kerja.
- Skor: 85–100 benar, 60–84 hampir benar, 0–59 salah. Jika ada kesalahan tata bahasa, skor di bawah 90.
note dan tip WAJIB bahasa Indonesia, bukan bahasa Mandarin. ${HANZI_RULE}`;

const RULES = `Cara menilai (gaya Duolingo: ramah, jelas, tidak bertele-tele):
- corrected: versi jawaban pelajar yang sudah dibetulkan dengan perubahan SEKECIL mungkin. Jika sudah benar, salin apa adanya.
- correctedPinyin: pinyin bertanda nada untuk corrected.
- errors: tiap kesalahan nyata saja. wrong = potongan PERSIS dari jawaban pelajar, right = penggantinya, type = grammar | word_choice | word_order | wrong_char | punctuation, note = 1–2 kalimat bahasa Indonesia: kenapa salah dan aturan/pola yang benar. Kosongkan jika tidak ada kesalahan.
- tip: SATU tips singkat bahasa Indonesia untuk pelajar ini.
- sample, samplePinyin, sampleTranslation: contoh jawaban yang bagus (hanzi, pinyin bertanda nada, terjemahan Indonesia).
- Skor: 85–100 benar (paling banyak salah kecil), 60–84 hampir benar, 0–59 salah atau tidak menjawab tugas.
Semua penjelasan dalam bahasa Indonesia. Jangan menilai terlalu keras untuk gaya bahasa yang wajar. ${HANZI_RULE}`;

function promptFor(category: WritingCategory, payload: unknown, key: unknown, answer: string, lean = false) {
  const rules = lean ? LEAN_RULES : RULES;
  if (category === "writing_picture") {
    const p = payload as PicturePayload;
    const k = PictureKey.safeParse(key);
    return `Kamu guru bahasa Mandarin yang menilai soal HSK 4 "看图，用词造句" (buat satu kalimat tentang gambar dengan kata tertentu) dari pelajar Indonesia.
Kata wajib: ${p.word.hanzi} (${p.word.pinyin}) — ${p.word.meaning}
Isi gambar: ${k.success ? k.data.scene : p.image.alt}
Jawaban pelajar: ${answer}

Nilai: (1) kata wajib dipakai dengan benar, (2) tata bahasa, (3) kalimat cocok dengan gambar (matchesPicture; cukup masuk akal, tidak harus persis). Jika kalimat membicarakan hal lain yang tidak ada hubungannya dengan gambar, matchesPicture = false dan skor paling tinggi 40, walaupun tata bahasanya benar.
${rules}`;
  }
  const p = payload as VocabSetPayload;
  return `Kamu guru bahasa Mandarin yang menilai latihan menulis paragraf HSK 4 dari pelajar Indonesia.
Topik: ${p.topic.zh} (${p.topic.id})
${p.words.length ? `Kata wajib: ${p.words.map((w) => `${w.hanzi} (${w.meaning})`).join("、")}` : "Soal 70 ujian HSK 4: tulis karangan ≥ 80 karakter tentang topik ini. Tidak ada kata wajib — nilai vocabulary dari ketepatan dan keragaman kosakata HSK 4."}
Paragraf pelajar: ${answer}

Nilai empat aspek, masing-masing 0–25: content (isi & relevansi topik), grammar (tata bahasa), vocabulary (pemakaian kata wajib: kata yang tidak dipakai atau salah pakai mengurangi nilai), fluency (kerapian & kelancaran kalimat). score = jumlah keempatnya.
${lean ? "" : `misusedWords: kata wajib yang dipakai dengan makna/tata bahasa yang salah (bukan yang tidak dipakai).
sample: contoh paragraf 80–120 karakter tentang topik yang sama dan memakai SEMUA kata wajib.
`}${rules}`;
}

type GradeError = { type: (typeof ERROR_TYPES)[number]; wrong: string; right: string; note: string };
const isId = (t: string) => (t.match(/[A-Za-z]/g) ?? []).length > (t.match(/\p{Script=Han}/gu) ?? []).length;
/** Indonesian prose with at most short hanzi examples: a Chinese clause (，/。 between hanzi) means the model switched language */
const isIdProse = (t: string) => isId(t) && (t.match(/\p{Script=Han}/gu) ?? []).length * 3 <= (t.match(/[A-Za-z]/g) ?? []).length
  && !/\p{Script=Han}{2,}[，。][^A-Za-z]*\p{Script=Han}{4,}/u.test(t);
/** 很/非常/特别 + adjective + 了 at the end of a clause describes a state and takes no 了 (not 很多/很久…了, nor a change of state: 已经很累了) */
/** 每 + measure/noun before the predicate needs 都: 每个人很激动 → 每个人都很激动 (only when the clause has no 都 yet) */
export const fixMeiDou = (t: string) => t.split(/(?<=[，。！？；])/u).map((clause) => clause.includes("都") ? clause
  : clause.replace(/(每[个天年次位件本家周]?\p{Script=Han}{0,3}?)(很|也|不|要|会)/u, "$1都$2")).join("");
export const fixHenLe = (t: string) => t.replace(/(?<!已经|越来越|变得|变|开始)(很|非常|特别|挺)(?![多久长少])(\p{Script=Han}{1,2}?)了(?=[，。！？；]|$)/gu, "$1$2");
const PUNCT = /^[\s，。！？、；：“”‘’（）《》…—·,.!?;:]*$/u;
/** a label the code can be sure of: missing/extra words are grammar, the same characters moved are word order */
function obviousType(e: GradeError): GradeError["type"] | null {
  if (PUNCT.test(e.wrong) && PUNCT.test(e.right)) return "punctuation";
  if (!e.wrong || !e.right || e.right.includes(e.wrong) || e.wrong.includes(e.right)) return "grammar";
  if ([...e.wrong].sort().join("") === [...e.right].sort().join("")) return "word_order";
  return null;
}
const EXPLAIN_SCHEMA = obj({ penjelasan: { type: "array", items: s }, tips: s });
/** the changed part only, without the shared characters the diff keeps around it: 赛是 → 赛很 becomes 是 → 很 */
function core(a: string, b: string): [string, string] {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  const ca = a.slice(i, a.length - j), cb = b.slice(i, b.length - j);
  // keep a word around a pure insertion/deletion so the line still reads: 每个人 → 每个人都
  return ca && cb ? [ca, cb] : [a, b];
}

/** the most common HSK 4 slips get a fixed, correct explanation instead of the model's guess */
function knownNote(answer: string, wrong: string, right: string): string {
  const [a, b] = core(wrong, right);
  if (b.endsWith("都") && !a.includes("都") && answer.includes("每"))
    return "Kalimat dengan 每 (setiap) hampir selalu memakai 都 sebelum kata kerja/sifat: 每个人都很激动。";
  if (a === "是" && /^(很|非常|特别|真|太)$/.test(b))
    return "是 tidak dipakai langsung di depan kata sifat. Pakai 很/非常 + kata sifat (比赛很成功), atau pola 是……的 (比赛是成功的).";
  if (wrong.endsWith("了") && right === wrong.slice(0, -1) && /很|非常|特别/.test(answer))
    return "很/非常 + kata sifat menggambarkan keadaan, jadi tidak perlu 了: 大家很激动, bukan 大家很激动了。";
  return "";
}

/**
 * Second, narrow pass for a small model: the changes are already known, so it only has to explain each one.
 * Indonesian system prompt, Indonesian field names and one worked example: without them qwen2.5:7b explains
 * in Chinese. Failure keeps what we have.
 */
export async function explainChanges(llm: LLMProvider, answer: string, corrected: string, errors: GradeError[], tip: string) {
  const fixed = errors.map((e) => ({ ...e, type: obviousType(e) ?? "word_choice" as const, note: knownNote(answer, e.wrong, e.right) || e.note })).map((e) => (knownNote(answer, e.wrong, e.right) ? { ...e, type: "grammar" as const } : e));
  if (fixed.every((e) => e.note) && tip) return { errors: fixed, tip };
  const list = fixed.length
    ? fixed.map((e, i) => { const [a, b] = core(e.wrong, e.right); return `${i + 1}. 「${a || "(tidak ada)"}」 → 「${b || "(dihapus)"}」`; }).join("\n")
    : "(tidak ada kesalahan)";
  try {
    const r = await llm.json(`Tugas: jelaskan kesalahan kalimat bahasa Mandarin seorang pelajar Indonesia (HSK 4). Tulis penjelasan dalam BAHASA INDONESIA; hanzi hanya untuk contoh, aksara sederhana (简体字).

Kalimat pelajar: ${answer}
Kalimat benar: ${corrected}
Perubahan:
${list}

Contoh gaya jawaban (untuk kasus lain):
{"penjelasan":["Kata 在 + tempat diletakkan sebelum kata kerja, bukan sesudahnya: 我在家吃饭, bukan 我吃饭在家."],"tips":"Ingat urutan dasar: subjek + waktu + tempat + kata kerja."}

Balas JSON: penjelasan = array berisi ${fixed.length} kalimat bahasa Indonesia (satu per perubahan, urutan sama): kenapa bentuk pelajar salah dan aturan/pola yang benar. tips = satu tips praktis bahasa Indonesia${fixed.length ? "" : " untuk membuat tulisan yang sudah benar ini lebih kaya (mis. kata sambung atau pola HSK 4 yang bisa dipakai); jangan mengada-adakan kesalahan"}.`,
      EXPLAIN_SCHEMA, { system: "Kamu guru bahasa Mandarin yang selalu menjelaskan dalam bahasa Indonesia. Balas hanya JSON." });
    const d = r.data as { penjelasan?: unknown[]; tips?: unknown };
    const ok = (t: unknown): t is string => typeof t === "string" && isIdProse(t) && t.length <= 400;
    const out = fixed.map((e, i) => { const n = d.penjelasan?.[i]; return { ...e, note: e.note || (ok(n) ? toSimplified(n.trim()) : "") }; });
    return { errors: out, tip: tip || (ok(d.tips) ? toSimplified(d.tips.trim()) : "") };
  } catch {
    return { errors: fixed, tip };
  }
}

export function providerFor(name: string | null): LLMProvider {
  if (name === "claude-cli") return new ClaudeCliProvider(process.env.CLAUDE_MODEL ?? "sonnet");
  const url = process.env.OLLAMA_URL;
  if (!url) throw new Error("OLLAMA_URL is not set");
  return new OpenAICompatProvider(url, process.env.OLLAMA_MODEL ?? "qwen2.5:7b");
}

export async function gradeSubmission(db: Db, submissionId: string, log = console.log) {
  const [sub] = await db.select().from(writingSubmission).where(eq(writingSubmission.id, submissionId));
  if (!sub || sub.status !== "queued") return;
  const [q] = await db.select().from(question).where(eq(question.id, sub.questionId));
  if (!q) return;
  const category = q.category as WritingCategory;
  const prev = (sub.feedback ?? {}) as Record<string, unknown>;
  const started = Date.now();

  try {
    const llm = providerFor(sub.provider);
    const lean = sub.provider !== "claude-cli";
    const Schema = category === "writing_picture" ? PictureGrade : ParagraphGrade;
    let grade: PictureGrade | ParagraphGrade | null = null, lastErr = "";
    for (let attempt = 0; attempt < 2 && !grade; attempt++) {
      try {
        const r = await llm.json(promptFor(category, q.payload, q.answerKey, sub.answerText, lean), lean ? LEAN[category] : SCHEMA[category],
          { system: "You are a precise, friendly Chinese teacher. Reply only with the required JSON." });
        const parsed = Schema.safeParse(r.data);
        if (parsed.success) grade = parsed.data;
        else lastErr = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      } catch (e) { lastErr = (e as Error).message; }
    }
    if (!grade) throw new Error(lastErr || "no grade");
    // traditional → simplified everywhere the model wrote Chinese (`wrong` stays: it quotes the student)
    grade.corrected = toSimplified(grade.corrected);
    grade.tip = toSimplified(grade.tip);
    grade.errors = grade.errors.map((e) => ({ ...e, right: toSimplified(e.right), note: toSimplified(e.note) }));
    if (grade.sample) grade.sample = toSimplified(grade.sample);
    if (lean) {
      // a small model rewrites well but lists errors and scores poorly: derive both from what it changed
      // a correction that adds a lot (a whole new sentence) is the model writing its own answer, not fixing this one
      if (hanCount(grade.corrected) - hanCount(sub.answerText) > Math.max(6, hanCount(sub.answerText) * 0.3)) grade.corrected = sub.answerText.trim();
      // the model often keeps 很 + adjective + 了; fix it in code so the change (and its fixed note) is never missed
      grade.corrected = fixMeiDou(fixHenLe(grade.corrected));
      const changes = diffChanges(sub.answerText.trim(), grade.corrected.trim());
      grade.errors = changes.slice(0, 12).map((c) => {
        const said = grade!.errors.find((e) => e.wrong && (c.wrong.includes(e.wrong) || e.wrong.includes(c.wrong)));
        return { type: said?.type ?? "grammar", wrong: c.wrong, right: c.right, note: said && isId(said.note) && said.note.length <= 400 ? said.note : "" };
      });
      grade.tip = ""; // the grading call's tip is often half Chinese; the explain pass writes it in Indonesian
      Object.assign(grade, await explainChanges(llm, sub.answerText.trim(), grade.corrected.trim(), grade.errors, grade.tip));
      const k = changes.length;
      if ("aspects" in grade) {
        grade.aspects.grammar = Math.min(grade.aspects.grammar, Math.max(0, 25 - 5 * k));
        if (k) grade.aspects.fluency = Math.min(grade.aspects.fluency, k >= 2 ? 20 : 22);
      } else if (k) grade.score = Math.min(grade.score, Math.max(30, 92 - 12 * k));
    }
    if (category === "writing_picture" && !grade.sample) {
      const k = PictureKey.safeParse(q.answerKey);
      if (k.success) Object.assign(grade, { sample: k.data.sample, samplePinyin: k.data.samplePinyin, sampleTranslation: k.data.sampleTranslation });
    }
    if ("misusedWords" in grade) {
      const targets = (q.payload as VocabSetPayload).words.map((w) => w.hanzi);
      grade.misusedWords = grade.misusedWords.filter((w) => targets.includes(w) && sub.answerText.includes(w));
    }
    // off-context answers must score badly in code too, not only when the model obeys the prompt
    const OFF_PICTURE_MAX = 40;
    if (category === "writing_picture" && !(grade as { matchesPicture?: boolean }).matchesPicture) grade.score = Math.min(grade.score, OFF_PICTURE_MAX);
    if ("aspects" in grade) {
      const targets = (q.payload as VocabSetPayload).words.map((w) => w.hanzi);
      if (targets.length) {
        const used = targets.filter((w) => sub.answerText.includes(w)).length;
        grade.aspects.vocabulary = Math.min(grade.aspects.vocabulary, Math.round((25 * used) / targets.length));
      }
    }
    if ("aspects" in grade) grade.score = grade.aspects.content + grade.aspects.grammar + grade.aspects.vocabulary + grade.aspects.fluency;
    // keep only errors that quote the student's text, so highlighting never points at nothing
    grade.errors = grade.errors.filter((e) => e.wrong && sub.answerText.includes(e.wrong));

    await db.transaction(async (tx) => {
      const [p] = await tx.select({ tz: profile.timezone }).from(profile).where(eq(profile.userId, sub.userId));
      const dayStart = startOfLocalDay(p?.tz ?? "Asia/Shanghai", new Date());
      // XP once per task per day, so resubmitting the same task can't farm XP
      const gradedToday = await tx.select({ id: writingSubmission.id }).from(writingSubmission).where(and(
        eq(writingSubmission.userId, sub.userId), eq(writingSubmission.questionId, sub.questionId),
        eq(writingSubmission.status, "graded"), gte(writingSubmission.gradedAt, dayStart)));
      const award = gradedToday.length ? null : category === "writing_picture" ? xpForWritingPicture(grade.score) : xpForParagraph(grade.score);
      const xp = await recordActivity(tx, sub.userId, award, `writing:${sub.id}`);
      // target words used wrongly (or a picture sentence that missed) go to the weak flashcard deck
      const weakIds = category === "writing_picture"
        ? (grade.score < 60 || !(grade as { matchesPicture?: boolean }).matchesPicture ? [(q.payload as PicturePayload).word.id] : [])
        : (q.payload as VocabSetPayload).words.filter((w) => ("misusedWords" in grade && grade.misusedWords.includes(w.hanzi)) || !sub.answerText.includes(w.hanzi)).map((w) => w.id);
      const weakAdded = await markWeak(tx, sub.userId, weakIds, "writing");
      await tx.update(writingSubmission).set({
        status: "graded", score: grade.score, gradedAt: new Date(),
        feedback: { ...prev, ...grade, verdict: verdict(grade.score), xp, weakAdded, provider: llm.name, ms: Date.now() - started },
      }).where(eq(writingSubmission.id, sub.id));
    });
    log(`graded ${sub.id} (${category}, ${llm.name}) → ${grade.score} in ${Math.round((Date.now() - started) / 1000)}s`);
  } catch (e) {
    const sample = category === "writing_picture" ? PictureKey.safeParse(q.answerKey) : null;
    await db.update(writingSubmission).set({
      status: "failed", gradedAt: new Date(),
      feedback: { ...prev, reason: "grader_error", message: (e as Error).message.slice(0, 300), sample: sample?.success ? sample.data : null },
    }).where(eq(writingSubmission.id, sub.id));
    log(`grading failed ${sub.id}: ${(e as Error).message}`);
  }
}
