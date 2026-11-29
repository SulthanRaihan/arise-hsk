/**
 * Reading question shapes (PRD F4, the official HSK 4 样卷 format), shared by the worker (generate +
 * validate), the API (serve + grade) and the web (render).
 *
 * `payload` is what the client sees. `answerKey` never leaves the server until the user has answered.
 * Every answer is a letter, so grading is the same for all five types.
 */
import { z } from "zod";

export const READING_CATEGORIES = [
  "reading_p1_sentence",
  "reading_p1_dialog",
  "reading_p2_short",
  "reading_p2_long",
  "reading_p3",
] as const;
export type ReadingCategory = (typeof READING_CATEGORIES)[number];

/** the marker for a gap in a sentence or dialogue line (P1); P3 passages use [[1]], [[2]], … */
export const BLANK = "（　）";

const Letter = z.enum(["A", "B", "C", "D", "E", "F"]);
const Option = z.object({ key: Letter, text: z.string().min(1) });

export const P1SentencePayload = z.object({
  options: z.array(Option).length(6),
  items: z.array(z.object({ text: z.string() })).length(5),
});
export const P1DialogPayload = z.object({
  options: z.array(Option).length(6),
  items: z.array(z.object({ a: z.string(), b: z.string() })).length(5),
});
const Choice = z.object({ question: z.string().min(2), options: z.array(Option).length(4) });
export const P2ShortPayload = z.object({ passage: z.string(), questions: z.array(Choice).length(1) });
export const P2LongPayload = z.object({ passage: z.string(), questions: z.array(Choice).min(2).max(3) });
export const P3Payload = z.object({
  passage: z.string(), // gaps written as [[1]] … [[4]]
  options: z.array(Option).min(3).max(4),
});

export const PAYLOAD = {
  reading_p1_sentence: P1SentencePayload,
  reading_p1_dialog: P1DialogPayload,
  reading_p2_short: P2ShortPayload,
  reading_p2_long: P2LongPayload,
  reading_p3: P3Payload,
} as const;

export type P1SentencePayload = z.infer<typeof P1SentencePayload>;
export type P1DialogPayload = z.infer<typeof P1DialogPayload>;
export type P2Payload = z.infer<typeof P2LongPayload>;
export type P3Payload = z.infer<typeof P3Payload>;
export type ReadingPayload = P1SentencePayload | P1DialogPayload | P2Payload | P3Payload;

export const AnswerKey = z.object({
  answers: z.array(Letter).min(1),
  explanations: z.array(z.string()).min(1), // one short Indonesian explanation per item
});
export type AnswerKey = z.infer<typeof AnswerKey>;

/** text length rules from the PRD (F4), counted in Chinese characters */
export const LENGTH = {
  reading_p1_sentence: { min: 15, max: 35 }, // per sentence
  reading_p1_dialog: { min: 8, max: 30 }, // per line
  reading_p2_short: { min: 50, max: 90 }, // passage
  reading_p2_long: { min: 100, max: 200 },
  reading_p3: { min: 120, max: 220 }, // passage with the answers filled in
} as const;

export const CATEGORY_INFO: Record<ReadingCategory, { title: string; zh: string; numbers: string; about: string }> = {
  reading_p1_sentence: { title: "Isi kata — kalimat", zh: "选词填空", numbers: "33–37", about: "6 kata, 5 kalimat, 1 pengecoh" },
  reading_p1_dialog: { title: "Isi kata — dialog", zh: "选词填空", numbers: "38–42", about: "6 kata, 5 dialog A/B, 1 pengecoh" },
  reading_p2_short: { title: "Bacaan pendek", zh: "阅读理解", numbers: "43–50", about: "1 teks, 1 pertanyaan" },
  reading_p2_long: { title: "Bacaan panjang", zh: "阅读理解", numbers: "51–57", about: "1 teks, 2–3 pertanyaan" },
  reading_p3: { title: "Isi kalimat", zh: "选句填空", numbers: "58–64", about: "1 cerita, 3–4 bagian kosong" },
};

/** Han characters only (what "字" counts) */
export const hanCount = (s: string) => (s.match(/\p{Script=Han}/gu) ?? []).length;

/** number of graded items in a question */
export function itemCount(category: ReadingCategory, payload: ReadingPayload): number {
  if (category === "reading_p1_sentence" || category === "reading_p1_dialog") return (payload as P1SentencePayload).items.length;
  if (category === "reading_p3") return (payload as P3Payload).options.length;
  return (payload as P2Payload).questions.length;
}

/** per-item grading; `given` may have gaps (unanswered = wrong) */
export function grade(key: AnswerKey, given: (string | null)[]) {
  const items = key.answers.map((answer, i) => ({ answer, given: given[i] ?? null, correct: given[i] === answer, explanation: key.explanations[i] ?? "" }));
  const correct = items.filter((i) => i.correct).length;
  return { items, correct, total: items.length, score: correct / items.length };
}
