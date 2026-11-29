/**
 * Answering a question and submitting writing — one implementation, used by the practice routes and by
 * the mock test, so quotas, XP, weak words and grading follow the same rules everywhere.
 */
import { and, eq, sql } from "drizzle-orm";
import { dailyQuota, markWeak, profile, type question, questionAttempt, recordActivity, vocabIdsFor, writingSubmission } from "@arise/db";
import {
  AnswerKey, grade, instantCheck, localDate, PictureKey, type PicturePayload, QUEUES, type ReadingCategory, startOfLocalDay,
  type VocabSetPayload, type WritingCategory, xpForReading,
} from "@arise/shared";
import { db } from "../db.ts";
import { graderFor } from "../env.ts";
import { queue } from "../queue.ts";

type QuestionRow = typeof question.$inferSelect;

export async function userDay(userId: string) {
  const [p] = await db.select({ tz: profile.timezone }).from(profile).where(eq(profile.userId, userId));
  const tz = p?.tz ?? "Asia/Shanghai";
  const now = new Date();
  return { today: localDate(tz, now), dayStart: startOfLocalDay(tz, now) };
}

/** grade one objective question for a user and record everything that follows from it */
export async function answerObjective(userId: string, q: QuestionRow, answers: (string | null)[]) {
  const result = grade(AnswerKey.parse(q.answerKey), answers);
  const category = q.category as ReadingCategory;
  const { today, dayStart } = await userDay(userId);
  let weakAdded = 0;
  const out = await db.transaction(async (tx) => {
    const earlier = await tx.select({ at: questionAttempt.createdAt }).from(questionAttempt)
      .where(and(eq(questionAttempt.userId, userId), eq(questionAttempt.questionId, q.id)));
    const firstAttempt = earlier.length === 0;
    const doneToday = earlier.some((e) => e.at >= dayStart);
    await tx.insert(questionAttempt).values({ userId, questionId: q.id, answers, score: result.score, isCorrect: result.correct === result.total });
    if (firstAttempt) {
      await tx.insert(dailyQuota).values({ userId, date: today, category, newItemsServed: q.itemCount })
        .onConflictDoUpdate({ target: [dailyQuota.userId, dailyQuota.date, dailyQuota.category], set: { newItemsServed: sql`${dailyQuota.newItemsServed} + ${q.itemCount}` } });
    }
    // P1 (word gaps): a wrong item puts both the right word and the one picked into the weak flashcard deck
    if (category === "reading_p1_sentence" || category === "reading_p1_dialog") {
      const opts = (q.payload as { options: { key: string; text: string }[] }).options;
      const words = result.items.filter((i) => !i.correct).flatMap((i) => [i.answer, i.given]).map((k) => opts.find((o) => o.key === k)?.text ?? "");
      weakAdded = await markWeak(tx, userId, await vocabIdsFor(tx, words), "reading");
    }
    // XP once per question per day, so answering the same question again can't farm XP
    const xp = await recordActivity(tx, userId, doneToday ? null : xpForReading(result.correct), `question:${q.id}`);
    const [qu] = await tx.select({ n: dailyQuota.newItemsServed }).from(dailyQuota)
      .where(and(eq(dailyQuota.userId, userId), eq(dailyQuota.date, today), eq(dailyQuota.category, category)));
    return { firstAttempt, xp, used: qu?.n ?? 0 };
  });
  return { result, weakAdded, ...out };
}

/** stage 1 check, then store the submission and queue the AI grade (stage 2) */
export async function submitWriting(user: { id: string; email: string }, q: QuestionRow, text: string, opts: { skipCheck?: boolean } = {}) {
  const category = q.category as WritingCategory;
  const check = instantCheck(category, text, q.payload as PicturePayload | VocabSetPayload);
  if (!check.ok && !opts.skipCheck) return { ok: false as const, problems: check.problems };
  const provider = graderFor(user.email);
  const { today } = await userDay(user.id);
  const sample = category === "writing_picture" ? PictureKey.safeParse(q.answerKey) : null;
  // the mock test submits whatever was written; an answer that fails the instant check is not sent to the AI
  const instantFail = !check.ok;
  const row = await db.transaction(async (tx) => {
    const [prev] = await tx.select({ id: writingSubmission.id }).from(writingSubmission)
      .where(and(eq(writingSubmission.userId, user.id), eq(writingSubmission.questionId, q.id))).limit(1);
    if (!prev) {
      await tx.insert(dailyQuota).values({ userId: user.id, date: today, category, newItemsServed: 1 })
        .onConflictDoUpdate({ target: [dailyQuota.userId, dailyQuota.date, dailyQuota.category], set: { newItemsServed: sql`${dailyQuota.newItemsServed} + 1` } });
    }
    const [s] = await tx.insert(writingSubmission).values({
      userId: user.id, questionId: q.id, answerText: text.trim(), provider,
      ...(instantFail
        ? { status: "graded" as const, score: 0, gradedAt: new Date(), feedback: { verdict: "wrong", score: 0, errors: [], tip: check.problems.join(" "), missing: check.missing, sample: sample?.success ? sample.data.sample : "", samplePinyin: sample?.success ? sample.data.samplePinyin : "", sampleTranslation: sample?.success ? sample.data.sampleTranslation : "", corrected: "", correctedPinyin: "" } }
        : provider === "none"
          ? { status: "failed" as const, gradedAt: new Date(), feedback: { reason: "no_grader", missing: check.missing, sample: sample?.success ? sample.data : null } }
          : { status: "queued" as const, feedback: { missing: check.missing } }),
    }).returning();
    return s!;
  });
  if (!instantFail && provider !== "none") {
    try { await (await queue()).send(QUEUES.gradeWriting, { submissionId: row.id }); }
    catch (e) {
      console.error("queue send failed", e);
      await db.update(writingSubmission).set({ status: "failed", gradedAt: new Date(), feedback: { reason: "queue_down", missing: check.missing } }).where(eq(writingSubmission.id, row.id));
      row.status = "failed";
    }
  }
  return { ok: true as const, row };
}
