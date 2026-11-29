import { XP, type Rating, type Track } from "./config.ts";

export type XpAward = { amount: number; track: Track | "all"; reason: string };

const clampScore = (s: number) => Math.max(0, Math.min(100, Math.round(s)));

/** 1 XP for a card rated Bisa (3) or Gampang (4); nothing for Lupa/Susah. */
export function xpForCardReview(rating: Rating): XpAward | null {
  return rating >= 3 ? { amount: XP.flashcardGoodOrEasy, track: "flashcard", reason: "card_review" } : null;
}

/** 2 XP per correct reading item. */
export function xpForReading(correctItems: number): XpAward | null {
  const n = Math.max(0, Math.floor(correctItems));
  return n ? { amount: n * XP.readingItemCorrect, track: "reading", reason: "reading_correct" } : null;
}

/** Picture writing (65–69): score ÷ 10, max 10. */
export function xpForWritingPicture(score: number): XpAward | null {
  const amount = Math.min(XP.writingPictureMax, Math.floor(clampScore(score) / XP.writingPictureDivisor));
  return amount ? { amount, track: "writing", reason: "writing_picture" } : null;
}

/** Paragraph practice (F3): score ÷ 5, max 20. */
export function xpForParagraph(score: number): XpAward | null {
  const amount = Math.min(XP.paragraphMax, Math.floor(clampScore(score) / XP.paragraphDivisor));
  return amount ? { amount, track: "writing", reason: "writing_paragraph" } : null;
}

/**
 * Daily-goal bonus (+5, once per day). Fires on the award that first takes the day's
 * total from below the goal to at or above it. Recorded with track "all" (PRD: counts
 * toward every leaderboard as the streak bonus).
 */
export function dailyGoalBonus(xpTodayBefore: number, xpTodayAfter: number, goal: number): XpAward | null {
  return xpTodayBefore < goal && xpTodayAfter >= goal
    ? { amount: XP.dailyGoalBonus, track: "all", reason: "daily_goal" }
    : null;
}
