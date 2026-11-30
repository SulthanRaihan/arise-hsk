/**
 * Stage 2 of writing grading (PRD "Penilaian writing ala Duolingo"). The provider comes from the
 * submission row, which the API set from the account (owner → claude -p, everyone else → Ollama).
 */
import { and, eq, gte } from "drizzle-orm";
import { type Db, markWeak, profile, question, recordActivity, writingSubmission } from "@arise/db";
import {
  diffChanges, ERROR_TYPES, ParagraphGrade, PictureGrade, PictureKey, type PicturePayload, startOfLocalDay, type VocabSetPayload,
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
      const isId = (t: string) => (t.match(/[A-Za-z]/g) ?? []).length > (t.match(/\p{Script=Han}/gu) ?? []).length;
      const changes = diffChanges(sub.answerText.trim(), grade.corrected.trim());
      grade.errors = changes.slice(0, 12).map((c) => {
        const said = grade!.errors.find((e) => e.wrong && (c.wrong.includes(e.wrong) || e.wrong.includes(c.wrong)));
        return { type: said?.type ?? "grammar", wrong: c.wrong, right: c.right, note: said && isId(said.note) ? said.note : "" };
      });
      if (!isId(grade.tip)) grade.tip = "";
      const k = changes.length;
      if ("aspects" in grade) {
        grade.aspects.grammar = Math.min(grade.aspects.grammar, Math.max(0, 25 - 4 * k));
        if (k) grade.aspects.fluency = Math.min(grade.aspects.fluency, 22);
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
