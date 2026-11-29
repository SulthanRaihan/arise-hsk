import type { ParagraphGrade, PictureGrade, PictureKey, ReadingCategory, WritingCategory } from "@arise/shared";

/** Thin client for /api/v1 (cookies are first-party thanks to the same-origin proxy). */
export class ApiError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}

export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(`/api/v1${path}`, {
    credentials: "include",
    ...rest,
    headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...rest.headers },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.error ?? `http_${res.status}`);
  }
  return res.json() as Promise<T>;
}

export type Me = {
  userId: string; email: string; username: string; avatarUrl: string | null; timezone: string;
  dailyGoal: number; xpToday: number; xpTotal: number; streakCurrent: number; streakBest: number;
  leagues: { track: "flashcard" | "reading" | "writing"; tier: number; tierId: string }[];
};

export type Direction = "hanzi_to_meaning" | "meaning_to_hanzi";
export type Example = { zh: string; pinyin: string | null; translationId: string | null; usageNote: string | null };
export type Vocab = {
  id: number; hanzi: string; pinyin: string; pos: string | null; meaningEn: string | null; meaningId: string | null;
  hskLevel: number; examples: Example[];
};
export type DueCard = {
  vocab: Vocab;
  isNew: boolean;
  state: number;
  preview: Record<"1" | "2" | "3" | "4", string>;
};
export type DueResponse = { cards: DueCard[]; dueTotal: number; newIntroducedToday: number; newRemainingToday: number };
export type ReviewResponse = {
  card: { state: number; due: string; reps: number; lapses: number };
  xp: { gained: number; bonus: number; xpToday: number; dailyGoal: number; goalReached: boolean; streak: number; xpTotal: number };
};

export type DeckStat = { total: number; seen: number; due: number };
export type DecksResponse = {
  all: DeckStat;
  weak: { total: number };
  lessons: (DeckStat & { lesson: number; zh: string; id: string })[];
  pages: (DeckStat & { page: number; from: string; to: string })[];
  newIntroducedToday: number;
  newPerDay: number;
};
export type CardStatus = "new" | "learning" | "review" | "weak";
export type BrowseResponse = { cards: { vocab: Vocab; status: CardStatus }[] };

/* ---------- reading ---------- */
export type Letter = "A" | "B" | "C" | "D" | "E" | "F";
export type ReadingQuestion = {
  id: string; category: ReadingCategory; payload: unknown; itemCount: number;
  mode: "new" | "review"; lastResult: { correct: number; total: number; at: string } | null;
};
export type NextQuestionResponse = {
  question: ReadingQuestion | null;
  quota: { used: number; limit: number };
  unseen: number;
  notice: "quota_done" | "bank_empty" | "nothing" | null;
};
export type AnswerResult = {
  items: { answer: Letter; given: Letter | null; correct: boolean; explanation: string }[];
  correct: number; total: number; firstAttempt: boolean; weakAdded?: number;
  xp: ReviewResponse["xp"];
  quota: { used: number; limit: number };
};
export type ReadingSummary = {
  categories: { category: ReadingCategory; questions: number; unseen: number; quotaUsed: number; quotaLimit: number; attempts: number; accuracy: number | null }[];
};

/* ---------- writing ---------- */
export type Grader = "claude-cli" | "ollama" | "none";
export type WritingTask = { id: string; category: WritingCategory; payload: unknown; done: boolean };
export type WritingNext = { task: WritingTask | null; quota: { used: number; limit: number }; grader: Grader };
export type WritingFeedback = Partial<PictureGrade & ParagraphGrade> & {
  verdict?: "correct" | "almost" | "wrong";
  missing?: string[];
  xp?: ReviewResponse["xp"];
  weakAdded?: number;
  reason?: "no_grader" | "grader_error" | "queue_down" | "timeout";
  message?: string;
  sample?: PictureKey | null;
};
export type WritingSubmission = {
  id: string; questionId: string; status: "queued" | "graded" | "failed"; answerText: string;
  score: number | null; feedback: WritingFeedback | null; provider: string | null; createdAt: string;
};
export type WritingSummary = {
  grader: Grader;
  categories: { category: WritingCategory; quotaUsed: number; quotaLimit: number; available: number; graded: number; avgScore: number | null }[];
};
