/** Words a user got wrong in Reading/Writing → the "kata lemah" flashcard deck. */
import { and, eq, inArray, sql } from "drizzle-orm";
import { FLASHCARD } from "@arise/shared";
import type { Tx } from "./xp.ts";
import { vocab, weakWord } from "./schema.ts";

/** how many Bisa/Gampang reviews take a word out of the weak deck again */
export const WEAK_CLEAR_AFTER = 2;

/** HSK vocab ids for hanzi strings (HSK 4 first when a word exists at several levels) */
export async function vocabIdsFor(tx: Tx, hanzi: string[]): Promise<number[]> {
  const want = [...new Set(hanzi.map((h) => h.trim()).filter(Boolean))];
  if (!want.length) return [];
  const rows = await tx.select({ id: vocab.id, hanzi: vocab.hanzi, level: vocab.hskLevel }).from(vocab).where(inArray(vocab.hanzi, want));
  return want.flatMap((h) => {
    const hit = rows.filter((r) => r.hanzi === h).sort((a, b) => (a.level === 4 ? -1 : b.level === 4 ? 1 : a.level - b.level))[0];
    return hit ? [hit.id] : [];
  });
}

export async function markWeak(tx: Tx, userId: string, vocabIds: number[], source: "reading" | "writing") {
  const ids = [...new Set(vocabIds)];
  if (!ids.length) return 0;
  await tx.insert(weakWord).values(ids.map((vocabId) => ({ userId, vocabId, source })))
    .onConflictDoUpdate({
      target: [weakWord.userId, weakWord.vocabId],
      set: { hits: sql`${weakWord.hits} + 1`, goodReviews: 0, lastAt: sql`now()`, source },
    });
  return ids.length;
}

/** after a flashcard review: two good reviews clear the word, a "Lupa" starts the count again */
export async function reviewedWeak(tx: Tx, userId: string, vocabId: number, rating: number) {
  if (rating === 1) {
    await tx.update(weakWord).set({ goodReviews: 0 }).where(and(eq(weakWord.userId, userId), eq(weakWord.vocabId, vocabId)));
  } else if (rating >= 3) {
    const [row] = await tx.update(weakWord).set({ goodReviews: sql`${weakWord.goodReviews} + 1` })
      .where(and(eq(weakWord.userId, userId), eq(weakWord.vocabId, vocabId))).returning({ good: weakWord.goodReviews });
    if (row && row.good >= WEAK_CLEAR_AFTER) await tx.delete(weakWord).where(and(eq(weakWord.userId, userId), eq(weakWord.vocabId, vocabId)));
  }
}

/** SQL condition: this vocab id is in the user's weak deck (forgotten often in flashcards, or wrong elsewhere) */
export const inWeakDeck = (userId: string, vocabIdCol: unknown) => sql`(
  ${vocabIdCol} in (select vocab_id from weak_word where user_id = ${userId})
  or ${vocabIdCol} in (select vocab_id from user_card where user_id = ${userId} and lapses >= ${FLASHCARD.weakMinLapses})
)`;
