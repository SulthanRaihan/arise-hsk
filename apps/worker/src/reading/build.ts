/**
 * What Claude returns for each reading category (JSON schema + zod), the structural checks from the PRD
 * ("jalur kualitas" step 2), and the conversion into the stored payload + answer key.
 *
 * Claude writes the answer WORDS / sentences; letters and option order are assigned here at random, so the
 * key can never be skewed (e.g. always "B") and P3 never comes out in A-B-C-D order.
 */
import { z } from "zod";
import {
  type AnswerKey, BLANK, hanCount, LENGTH, type ReadingCategory, type ReadingPayload,
} from "@arise/shared";

const LETTERS = ["A", "B", "C", "D", "E", "F"] as const;
type Letter = (typeof LETTERS)[number];
export type Rng = () => number;

const shuffle = <T>(xs: T[], rng: Rng): T[] => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
};

/** any way a model may write a gap → the one canonical marker */
export const normalizeBlank = (s: string) => s.trim().replace(/（\s*）|\(\s*\)|_{2,}|＿{2,}/g, BLANK);
const count = (s: string, sub: string) => s.split(sub).length - 1;

/* ---------------- raw shapes (what Claude must return) ---------------- */
const str = { type: "string" } as const;
const obj = (props: Record<string, object>) => ({ type: "object", additionalProperties: false, required: Object.keys(props), properties: props });
const arr = (items: object, min: number, max = min) => ({ type: "array", minItems: min, maxItems: max, items });
const choiceQ = obj({ question: str, options: arr(str, 4), answer_index: { type: "integer", minimum: 0, maximum: 3 }, explanation: str });

const speakerEnum = (xs: string[]) => ({ type: "string", enum: xs });
const RAW_ITEM: Record<ReadingCategory, object> = {
  listening_p1: obj({ topic: str, lines: arr(obj({ speaker: speakerEnum(["男", "女"]), text: str }), 2, 3), question: str, options: arr(str, 4), answer_index: { type: "integer", minimum: 0, maximum: 3 }, explanation: str }),
  listening_p2: obj({ topic: str, lines: arr(obj({ speaker: speakerEnum(["男", "女", "旁白"]), text: str }), 1, 8), questions: arr(choiceQ, 1, 2) }),
  reading_p1_sentence: obj({ topic: str, distractor: str, sentences: arr(obj({ text: str, answer: str, explanation: str }), 5) }),
  reading_p1_dialog: obj({ topic: str, distractor: str, dialogs: arr(obj({ a: str, b: str, answer: str, explanation: str }), 5) }),
  reading_p2_short: obj({ topic: str, passage: str, questions: arr(choiceQ, 1) }),
  reading_p2_long: obj({ topic: str, passage: str, questions: arr(choiceQ, 2, 3) }),
  reading_p3: obj({ topic: str, passage: str, sentences: arr(obj({ text: str, explanation: str }), 3, 4) }),
};
export const rawSchema = (category: ReadingCategory, n: number) => obj({ items: arr(RAW_ITEM[category], n) });

const S = z.string().trim();
const ChoiceQ = z.object({ question: S.min(2), options: z.array(S.min(1)).length(4), answer_index: z.number().int().min(0).max(3), explanation: S.min(4) });
const Line = (sp: [string, ...string[]]) => z.object({ speaker: z.enum(sp), text: S.min(2) });
export const RAW = {
  listening_p1: z.object({ topic: S, lines: z.array(Line(["男", "女"])).min(2).max(3), question: S.min(2), options: z.array(S.min(1)).length(4), answer_index: z.number().int().min(0).max(3), explanation: S.min(4) }),
  listening_p2: z.object({ topic: S, lines: z.array(Line(["男", "女", "旁白"])).min(1).max(8), questions: z.array(ChoiceQ).min(1).max(2) }),
  reading_p1_sentence: z.object({ topic: S, distractor: S.min(1), sentences: z.array(z.object({ text: S, answer: S.min(1), explanation: S.min(4) })).length(5) }),
  reading_p1_dialog: z.object({ topic: S, distractor: S.min(1), dialogs: z.array(z.object({ a: S, b: S, answer: S.min(1), explanation: S.min(4) })).length(5) }),
  reading_p2_short: z.object({ topic: S, passage: S, questions: z.array(ChoiceQ).length(1) }),
  reading_p2_long: z.object({ topic: S, passage: S, questions: z.array(ChoiceQ).min(2).max(3) }),
  reading_p3: z.object({ topic: S, passage: S, sentences: z.array(z.object({ text: S.min(2), explanation: S.min(4) })).min(3).max(4) }),
} as const;

export type Built = { payload: ReadingPayload; answerKey: AnswerKey; itemCount: number; text: string; topic: string };
export type BuildResult = { ok: true; value: Built } | { ok: false; problems: string[] };

const inRange = (n: number, r: { min: number; max: number }) => n >= r.min && n <= r.max;
const fill = (s: string, word: string) => s.replace(BLANK, word);
const noLatin = (label: string, s: string, problems: string[]) => { if (/[A-Za-z]/.test(s.replace(/\[\[\d\]\]/g, ""))) problems.push(`${label}: contains latin letters`); };

/** explanations are for Indonesian learners: mostly Indonesian, quoting the Chinese words is fine */
const indonesian = (s: string) => (s.match(/[A-Za-z]/g) ?? []).length >= 12 && (s.match(/[A-Za-z]/g) ?? []).length >= hanCount(s);

/** check one raw item and turn it into payload + key, or list what is wrong with it */
export function build(category: ReadingCategory, raw: unknown, rng: Rng = Math.random): BuildResult {
  const parsed = RAW[category].safeParse(raw);
  if (!parsed.success) return { ok: false, problems: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
  const problems: string[] = [];
  const d = parsed.data as { sentences?: { explanation: string }[]; dialogs?: { explanation: string }[]; questions?: { explanation: string }[]; explanation?: string };
  const explanations = d.explanation ? [d.explanation] : (d.sentences ?? d.dialogs ?? d.questions ?? []).map((x) => x.explanation);
  if (explanations.some((e) => !indonesian(e))) problems.push("every explanation must be written in Indonesian (Chinese only for quoted words)");

  if (category === "reading_p1_sentence" || category === "reading_p1_dialog") {
    const r = parsed.data as z.infer<typeof RAW.reading_p1_sentence> & z.infer<typeof RAW.reading_p1_dialog>;
    const isDialog = category === "reading_p1_dialog";
    const rows = isDialog
      ? r.dialogs.map((d) => ({ a: normalizeBlank(d.a), b: normalizeBlank(d.b), answer: d.answer, explanation: d.explanation }))
      : r.sentences.map((s) => ({ a: normalizeBlank(s.text), b: "", answer: s.answer, explanation: s.explanation }));
    const words = [...rows.map((x) => x.answer), r.distractor];
    if (new Set(words).size !== 6) problems.push("the 5 answers and the distractor must be 6 different words");
    words.forEach((w) => { if (!/^\p{Script=Han}{1,4}$/u.test(w)) problems.push(`option "${w}" must be 1–4 Chinese characters`); });
    rows.forEach((x, i) => {
      const blanks = count(x.a, BLANK) + count(x.b, BLANK);
      if (blanks !== 1) problems.push(`item ${i + 1}: needs exactly one ${BLANK}, has ${blanks}`);
      const lines = isDialog ? [x.a, x.b] : [x.a];
      lines.forEach((line, j) => {
        const n = hanCount(line.includes(BLANK) ? fill(line, x.answer) : line);
        if (!inRange(n, LENGTH[category])) problems.push(`item ${i + 1}${isDialog ? (j ? " B" : " A") : ""}: ${n} characters, needs ${LENGTH[category].min}–${LENGTH[category].max}`);
        noLatin(`item ${i + 1}`, line, problems);
      });
      if (isDialog && (/^[AB][：:]/.test(x.a) || /^[AB][：:]/.test(x.b))) problems.push(`item ${i + 1}: do not prefix lines with A：/B：`);
    });
    if (problems.length) return { ok: false, problems };
    const order = shuffle(words, rng);
    const letterOf = (w: string) => LETTERS[order.indexOf(w)]!;
    const options = order.map((w, i) => ({ key: LETTERS[i]!, text: w }));
    const payload = isDialog
      ? { options, items: rows.map((x) => ({ a: x.a, b: x.b })) }
      : { options, items: rows.map((x) => ({ text: x.a })) };
    return {
      ok: true,
      value: {
        payload, itemCount: 5, topic: r.topic,
        answerKey: { answers: rows.map((x) => letterOf(x.answer)), explanations: rows.map((x) => x.explanation) },
        text: rows.map((x) => fill(x.a + x.b, x.answer)).join(""),
      },
    };
  }

  if (category === "listening_p1" || category === "listening_p2") {
    type Q = { question: string; options: string[]; answer_index: number; explanation: string };
    const r = parsed.data as { topic: string; lines: { speaker: "男" | "女" | "旁白"; text: string }[]; questions?: Q[] } & Partial<Q>;
    const qs: Q[] = r.questions ?? [{ question: r.question!, options: r.options!, answer_index: r.answer_index!, explanation: r.explanation! }];
    const lines = r.lines.map((l) => ({ speaker: l.speaker, text: l.text.replace(/^(男|女|旁白)[：:]\s*/, "") }));
    const n = hanCount(lines.map((l) => l.text).join(""));
    if (!inRange(n, LENGTH[category])) problems.push(`spoken text: ${n} characters, needs ${LENGTH[category].min}–${LENGTH[category].max}`);
    if (category === "listening_p1" && new Set(lines.map((l) => l.speaker)).size < 2) problems.push("a short dialogue needs both 男 and 女");
    if (lines.some((l) => hanCount(l.text) > 70)) problems.push("one spoken line is too long (max 70 characters)");
    lines.forEach((l, i) => noLatin(`line ${i + 1}`, l.text, problems));
    qs.forEach((q, i) => {
      if (new Set(q.options).size !== 4) problems.push(`question ${i + 1}: the 4 options must differ`);
      if (q.options.some((o) => hanCount(o) > 12)) problems.push(`question ${i + 1}: options must be short (max 12 characters)`);
      if (q.options.some((o) => /^[A-D][\s.．、]/.test(o))) problems.push(`question ${i + 1}: options must not start with a letter`);
    });
    if (problems.length) return { ok: false, problems };
    const answers: Letter[] = [];
    const questions = qs.map((q) => {
      const order = shuffle(q.options.map((text, i) => ({ text, i })), rng);
      answers.push(LETTERS[order.findIndex((o) => o.i === q.answer_index)]!);
      return { question: q.question.replace(/^(问|★)[：:]?\s*/, ""), options: order.map((o, k) => ({ key: LETTERS[k]!, text: o.text })) };
    });
    return {
      ok: true,
      value: {
        payload: { lines, questions }, itemCount: questions.length, topic: r.topic,
        answerKey: { answers, explanations: qs.map((q) => q.explanation) },
        text: lines.map((l) => l.text).join("") + qs.map((q) => q.question + q.options.join("")).join(""),
      },
    };
  }

  if (category === "reading_p2_short" || category === "reading_p2_long") {
    const r = parsed.data as z.infer<typeof RAW.reading_p2_long>;
    const n = hanCount(r.passage);
    if (!inRange(n, LENGTH[category])) problems.push(`passage: ${n} characters, needs ${LENGTH[category].min}–${LENGTH[category].max}`);
    noLatin("passage", r.passage, problems);
    r.questions.forEach((q, i) => {
      if (new Set(q.options).size !== 4) problems.push(`question ${i + 1}: the 4 options must differ`);
      if (q.options.some((o) => /^[A-D][\s.．、]/.test(o))) problems.push(`question ${i + 1}: options must not start with a letter`);
    });
    if (problems.length) return { ok: false, problems };
    const answers: Letter[] = [];
    const questions = r.questions.map((q) => {
      const order = shuffle(q.options.map((text, i) => ({ text, i })), rng);
      answers.push(LETTERS[order.findIndex((o) => o.i === q.answer_index)]!);
      return { question: q.question.replace(/^★\s*/, ""), options: order.map((o, k) => ({ key: LETTERS[k]!, text: o.text })) };
    });
    return {
      ok: true,
      value: {
        payload: { passage: r.passage, questions }, itemCount: questions.length, topic: r.topic,
        answerKey: { answers, explanations: r.questions.map((q) => q.explanation) },
        text: r.passage + r.questions.map((q) => q.question.replace(/^★\s*/, "") + q.options.join("")).join(""),
      },
    };
  }

  // reading_p3
  const r = parsed.data as z.infer<typeof RAW.reading_p3>;
  const k = r.sentences.length;
  const passage = r.passage.trim().replace(/[（(]\s*(\d)\s*[)）]/g, "[[$1]]");
  for (let i = 1; i <= k; i++) if (count(passage, `[[${i}]]`) !== 1) problems.push(`passage: gap [[${i}]] must appear exactly once`);
  if (/\[\[(\d)\]\]/.test(passage) && [...passage.matchAll(/\[\[(\d)\]\]/g)].some((m) => Number(m[1]) > k)) problems.push(`passage: has more gaps than sentences`);
  const order = [...passage.matchAll(/\[\[(\d)\]\]/g)].map((m) => Number(m[1]));
  if (order.join() !== Array.from({ length: k }, (_, i) => i + 1).join()) problems.push("passage: gaps must be numbered [[1]]… in reading order");
  if (new Set(r.sentences.map((s) => s.text)).size !== k) problems.push("sentences must differ");
  const filled = r.sentences.reduce((p, s, i) => p.replace(`[[${i + 1}]]`, s.text), passage);
  const n = hanCount(filled);
  if (!inRange(n, LENGTH.reading_p3)) problems.push(`passage with answers: ${n} characters, needs ${LENGTH.reading_p3.min}–${LENGTH.reading_p3.max}`);
  noLatin("passage", filled, problems);
  if (problems.length) return { ok: false, problems };
  let perm: number[];
  do perm = shuffle(r.sentences.map((_, i) => i), rng); while (perm.every((v, i) => v === i)); // never A-B-C-D
  const options = perm.map((si, idx) => ({ key: LETTERS[idx]!, text: r.sentences[si]!.text.replace(/[。，,.]$/, "") }));
  const answers = r.sentences.map((_, si) => LETTERS[perm.indexOf(si)]!);
  return {
    ok: true,
    value: {
      payload: { passage, options }, itemCount: k, topic: r.topic,
      answerKey: { answers, explanations: r.sentences.map((s) => s.explanation) },
      text: filled,
    },
  };
}
