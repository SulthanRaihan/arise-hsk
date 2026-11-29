/**
 * Writing (PRD F3, F5): shapes, the instant check (stage 1, no AI) and the grading result (stage 2).
 */
import { z } from "zod";
import { QUOTA } from "./config.ts";
import { hanCount } from "./questions.ts";

export const WRITING_CATEGORIES = ["writing_picture", "writing_vocab_set"] as const;
export type WritingCategory = (typeof WRITING_CATEGORIES)[number];

export const QUEUES = { gradeWriting: "grade-writing", generateBank: "generate-bank", settleLeague: "settle-league" } as const;

const Word = z.object({ id: z.number(), hanzi: z.string(), pinyin: z.string(), meaning: z.string() });
export type WritingWord = z.infer<typeof Word>;

/** 65–69 看图，用词造句: one photo + one HSK 4 word */
export const PicturePayload = z.object({
  word: Word,
  image: z.object({
    url: z.string(), thumb: z.string(), alt: z.string(), color: z.string().nullable(),
    author: z.string(), authorUrl: z.string(), photoUrl: z.string(),
  }),
});
export type PicturePayload = z.infer<typeof PicturePayload>;
export const PictureKey = z.object({ sample: z.string(), samplePinyin: z.string(), sampleTranslation: z.string(), scene: z.string() });
export type PictureKey = z.infer<typeof PictureKey>;

/** F3 paragraph practice (prep for question 70): 6–8 target words + a topic */
export const VocabSetPayload = z.object({ topic: z.object({ zh: z.string(), id: z.string() }), words: z.array(Word).max(10) }); // no words = the mock-test essay (70)
export type VocabSetPayload = z.infer<typeof VocabSetPayload>;

export const WRITING_TOPICS = [
  { zh: "我的周末", id: "Akhir pekanku" }, { zh: "一次难忘的旅行", id: "Perjalanan yang tak terlupakan" },
  { zh: "我的好朋友", id: "Sahabatku" }, { zh: "学习汉语的经验", id: "Pengalaman belajar bahasa Mandarin" },
  { zh: "我的家乡", id: "Kampung halamanku" }, { zh: "健康的生活", id: "Hidup sehat" },
  { zh: "网上购物", id: "Belanja online" }, { zh: "我的理想工作", id: "Pekerjaan impianku" },
  { zh: "一次面试", id: "Sebuah wawancara kerja" }, { zh: "保护环境", id: "Melindungi lingkungan" },
  { zh: "第一次做饭", id: "Pertama kali memasak" }, { zh: "手机和生活", id: "HP dan kehidupan" },
  { zh: "租房子", id: "Menyewa rumah" }, { zh: "过生日", id: "Merayakan ulang tahun" },
  { zh: "在中国留学", id: "Kuliah di Tiongkok" }, { zh: "压力和放松", id: "Stres dan bersantai" },
] as const;

export const WRITING_INFO: Record<WritingCategory, { title: string; zh: string; numbers: string; about: string }> = {
  writing_picture: { title: "Kalimat dari gambar", zh: "看图，用词造句", numbers: "65–69", about: "1 foto + 1 kata → 1 kalimat" },
  writing_vocab_set: { title: "Paragraf kosakata", zh: "用词写短文", numbers: "70 (latihan)", about: "6–8 kata + topik → paragraf ≥ 80 karakter" },
};

/* ---------------- stage 1: instant check (no AI, < 100 ms) ---------------- */
const ALLOWED = /^[\p{Script=Han}\d，。！？、；：“”‘’（）《》…—·\s]*$/u;

export function instantCheck(category: WritingCategory, text: string, payload: PicturePayload | VocabSetPayload) {
  const t = text.trim();
  const problems: string[] = [];
  const n = hanCount(t);
  if (!ALLOWED.test(t)) problems.push("Hanya boleh huruf Mandarin dan tanda baca Mandarin (，。！？). Hapus huruf latin atau tanda baca biasa.");
  if (category === "writing_picture") {
    const w = (payload as PicturePayload).word.hanzi;
    if (!t.includes(w)) problems.push(`Kalimat wajib memakai kata ${w}.`);
    if (n < 6) problems.push("Kalimat terlalu pendek (minimal 6 karakter).");
    if (n > 60) problems.push("Cukup satu kalimat (maksimal 60 karakter).");
    return { ok: problems.length === 0, problems, chars: n, missing: t.includes(w) ? [] : [w] };
  }
  const words = (payload as VocabSetPayload).words.map((x) => x.hanzi);
  const missing = words.filter((w) => !t.includes(w));
  if (n < QUOTA.writingMinChars) problems.push(`Paragraf minimal ${QUOTA.writingMinChars} karakter (sekarang ${n}).`);
  if (n > 400) problems.push("Paragraf terlalu panjang (maksimal 400 karakter).");
  return { ok: problems.length === 0, problems, chars: n, missing };
}

/* ---------------- stage 2: what the AI grader returns ---------------- */
export const ERROR_TYPES = ["grammar", "word_choice", "word_order", "wrong_char", "punctuation"] as const;
export const ERROR_LABEL: Record<(typeof ERROR_TYPES)[number], string> = {
  grammar: "Tata bahasa", word_choice: "Pilihan kata", word_order: "Urutan kata", wrong_char: "Karakter salah", punctuation: "Tanda baca",
};

const GradeBase = {
  score: z.number().int().min(0).max(100),
  corrected: z.string(),
  correctedPinyin: z.string().default(""), // the lean (local model) grade leaves pinyin and the sample out
  errors: z.array(z.object({ type: z.enum(ERROR_TYPES), wrong: z.string(), right: z.string(), note: z.string() })).max(12),
  tip: z.string(),
  sample: z.string().default(""),
  samplePinyin: z.string().default(""),
  sampleTranslation: z.string().default(""),
};
export const PictureGrade = z.object({ ...GradeBase, matchesPicture: z.boolean().default(true) });
export const ParagraphGrade = z.object({
  ...GradeBase,
  aspects: z.object({ content: z.number().int().min(0).max(25), grammar: z.number().int().min(0).max(25), vocabulary: z.number().int().min(0).max(25), fluency: z.number().int().min(0).max(25) }),
  misusedWords: z.array(z.string()).default([]),
});
export type PictureGrade = z.infer<typeof PictureGrade>;
export type ParagraphGrade = z.infer<typeof ParagraphGrade>;
export type WritingGrade = PictureGrade | ParagraphGrade;

export const verdict = (score: number) =>
  score >= QUOTA.writingGrade.correct ? "correct" as const : score >= QUOTA.writingGrade.almost ? "almost" as const : "wrong" as const;
