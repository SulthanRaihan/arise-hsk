import {
  bigserial, boolean, date, index, integer, jsonb, pgEnum, pgTable, primaryKey,
  real, smallint, text, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { CATEGORIES } from "@arise/shared";

/* ============ Better Auth core tables (managed by Better Auth) ============ */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
}, (t) => [index("session_user_idx").on(t.userId)]);

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => [index("account_user_idx").on(t.userId)]);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => [index("verification_identifier_idx").on(t.identifier)]);

/* ============ Arise ============ */

const tsz = (name: string) => timestamp(name, { withTimezone: true });
const userRef = () => text("user_id").notNull().references(() => user.id, { onDelete: "cascade" });

export const trackEnum = pgEnum("track", ["flashcard", "reading", "writing"]);
export const xpTrackEnum = pgEnum("xp_track", ["flashcard", "reading", "writing", "all"]);
export const categoryEnum = pgEnum("question_category", CATEGORIES);
export const directionEnum = pgEnum("card_direction", ["hanzi_to_meaning", "meaning_to_hanzi"]);
export const questionStatusEnum = pgEnum("question_status", ["active", "flagged", "retired"]);
export const submissionStatusEnum = pgEnum("submission_status", ["queued", "graded", "failed"]);
export const reportReasonEnum = pgEnum("report_reason", ["wrong_answer", "ambiguous", "out_of_level", "other"]);

/** 1:1 with Better Auth `user` */
export const profile = pgTable("profile", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  username: text("username").notNull(),
  avatarUrl: text("avatar_url"),
  timezone: text("timezone").notNull().default("Asia/Shanghai"),
  dailyGoal: integer("daily_goal").notNull().default(20),
  xpTotal: integer("xp_total").notNull().default(0),
  streakCurrent: integer("streak_current").notNull().default(0),
  streakBest: integer("streak_best").notNull().default(0),
  lastActiveDate: date("last_active_date"),
  createdAt: tsz("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("profile_username_lower_uq").on(sql`lower(${t.username})`)]);

/** id = official syllabus number (1–11000), so it stays stable across re-seeds */
export const vocab = pgTable("vocab", {
  id: integer("id").primaryKey(),
  hanzi: text("hanzi").notNull(),
  homograph: smallint("homograph"),
  pinyin: text("pinyin").notNull(),
  pos: text("pos"),
  meaningEn: text("meaning_en"),
  meaningId: text("meaning_id"),
  hskLevel: smallint("hsk_level").notNull(), // 7 = the shared 7–9 band, 0 = beyond the syllabus (textbook extras)
  lesson: text("lesson"), // New HSK Course 4A lesson, filled later
  imageQuery: text("image_query"),
}, (t) => [index("vocab_level_idx").on(t.hskLevel), index("vocab_hanzi_idx").on(t.hanzi)]);

/** textbook lesson membership (a word can appear in more than one lesson) */
export const vocabLesson = pgTable("vocab_lesson", {
  vocabId: integer("vocab_id").notNull().references(() => vocab.id, { onDelete: "cascade" }),
  book: text("book").notNull(), // "4A"
  lesson: smallint("lesson").notNull(),
}, (t) => [primaryKey({ columns: [t.vocabId, t.book, t.lesson] }), index("vocab_lesson_book_idx").on(t.book, t.lesson)]);

export const vocabExample = pgTable("vocab_example", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  vocabId: integer("vocab_id").notNull().references(() => vocab.id, { onDelete: "cascade" }),
  sort: smallint("sort").notNull().default(0),
  zh: text("zh").notNull(),
  pinyin: text("pinyin"),
  translationId: text("translation_id"),
  usageNote: text("usage_note"),
}, (t) => [index("vocab_example_vocab_idx").on(t.vocabId)]);

/** FSRS state per (user, word, direction) — mirrors ts-fsrs `Card` */
export const userCard = pgTable("user_card", {
  userId: userRef(),
  vocabId: integer("vocab_id").notNull().references(() => vocab.id, { onDelete: "cascade" }),
  direction: directionEnum("direction").notNull(),
  state: smallint("state").notNull().default(0), // 0 New, 1 Learning, 2 Review, 3 Relearning
  stability: real("stability").notNull().default(0),
  difficulty: real("difficulty").notNull().default(0),
  scheduledDays: integer("scheduled_days").notNull().default(0),
  learningSteps: integer("learning_steps").notNull().default(0),
  reps: integer("reps").notNull().default(0),
  lapses: integer("lapses").notNull().default(0),
  dueAt: tsz("due_at").notNull().defaultNow(),
  lastReviewAt: tsz("last_review_at"),
  createdAt: tsz("created_at").notNull().defaultNow(), // first review = "new card introduced"
}, (t) => [
  primaryKey({ columns: [t.userId, t.vocabId, t.direction] }),
  index("user_card_due_idx").on(t.userId, t.direction, t.dueAt),
  index("user_card_created_idx").on(t.userId, t.direction, t.createdAt),
]);

export const cardReview = pgTable("card_review", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: userRef(),
  vocabId: integer("vocab_id").notNull().references(() => vocab.id, { onDelete: "cascade" }),
  direction: directionEnum("direction").notNull(),
  rating: smallint("rating").notNull(), // 1 Lupa, 2 Susah, 3 Bisa, 4 Gampang
  reviewedAt: tsz("reviewed_at").notNull().defaultNow(),
}, (t) => [index("card_review_user_idx").on(t.userId, t.reviewedAt), index("card_review_vocab_idx").on(t.userId, t.vocabId)]);

/** Question bank. answer_key is NEVER sent to the client. */
export const question = pgTable("question", {
  id: uuid("id").primaryKey().defaultRandom(),
  category: categoryEnum("category").notNull(),
  payload: jsonb("payload").notNull(),
  answerKey: jsonb("answer_key").notNull(),
  itemCount: smallint("item_count").notNull(),
  vocabIds: integer("vocab_ids").array().notNull().default(sql`'{}'::integer[]`),
  status: questionStatusEnum("status").notNull().default("active"),
  sourceModel: text("source_model"),
  reportCount: integer("report_count").notNull().default(0),
  createdAt: tsz("created_at").notNull().defaultNow(),
}, (t) => [index("question_pick_idx").on(t.category, t.status, t.createdAt)]);

export const questionAttempt = pgTable("question_attempt", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: userRef(),
  questionId: uuid("question_id").notNull().references(() => question.id, { onDelete: "cascade" }),
  answers: jsonb("answers").notNull(),
  score: real("score").notNull(), // 0–1
  isCorrect: boolean("is_correct").notNull(),
  createdAt: tsz("created_at").notNull().defaultNow(),
}, (t) => [index("question_attempt_user_idx").on(t.userId, t.questionId), index("question_attempt_recent_idx").on(t.userId, t.createdAt)]);

/** Counted per item, not per set (PRD) */
export const dailyQuota = pgTable("daily_quota", {
  userId: userRef(),
  date: date("date").notNull(), // user's local date
  category: categoryEnum("category").notNull(),
  newItemsServed: integer("new_items_served").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.userId, t.date, t.category] })]);

export const writingSubmission = pgTable("writing_submission", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: userRef(),
  questionId: uuid("question_id").notNull().references(() => question.id, { onDelete: "cascade" }),
  answerText: text("answer_text").notNull(),
  status: submissionStatusEnum("status").notNull().default("queued"),
  provider: text("provider"), // "claude-cli" (owner) | "ollama" (everyone else)
  feedback: jsonb("feedback"),
  score: smallint("score"), // 0–100
  createdAt: tsz("created_at").notNull().defaultNow(),
  gradedAt: tsz("graded_at"),
}, (t) => [index("writing_submission_user_idx").on(t.userId, t.createdAt), index("writing_submission_status_idx").on(t.status)]);

/** One report per user per question, so "2+ reports" means 2+ different people */
/** words a user got wrong in Reading/Writing; they join the "kata lemah" flashcard deck until reviewed well twice */
export const weakWord = pgTable("weak_word", {
  userId: userRef(),
  vocabId: integer("vocab_id").notNull().references(() => vocab.id, { onDelete: "cascade" }),
  source: text("source").notNull(), // "reading" | "writing"
  hits: integer("hits").notNull().default(1),
  goodReviews: smallint("good_reviews").notNull().default(0),
  lastAt: tsz("last_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.vocabId] })]);

/** a timed mock exam: which questions it holds (plan), what was answered, and the result */
export const mockTest = pgTable("mock_test", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: userRef(),
  plan: jsonb("plan").notNull(), // [{ section, questionId, category, from, to }]
  answers: jsonb("answers"),
  result: jsonb("result"),
  createdAt: tsz("created_at").notNull().defaultNow(),
  finishedAt: tsz("finished_at"),
}, (t) => [index("mock_test_user_idx").on(t.userId, t.createdAt)]);

export const questionReport = pgTable("question_report", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: userRef(),
  questionId: uuid("question_id").notNull().references(() => question.id, { onDelete: "cascade" }),
  reason: reportReasonEnum("reason").notNull(),
  note: text("note"),
  createdAt: tsz("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("question_report_user_question_uq").on(t.userId, t.questionId)]);

/** Leaderboards are computed from here. track "all" = daily-goal bonus, counted on every board. */
export const xpEvent = pgTable("xp_event", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: userRef(),
  amount: integer("amount").notNull(),
  track: xpTrackEnum("track").notNull(),
  reason: text("reason").notNull(),
  refId: text("ref_id"),
  createdAt: tsz("created_at").notNull().defaultNow(),
}, (t) => [index("xp_event_track_time_idx").on(t.track, t.createdAt), index("xp_event_user_time_idx").on(t.userId, t.createdAt)]);

/** Current tier per user per track (0 = Bronze … 7 = Legend, see TIERS in @arise/shared) */
export const userLeague = pgTable("user_league", {
  userId: userRef(),
  track: trackEnum("track").notNull(),
  tier: smallint("tier").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.userId, t.track] })]);

/** Weekly snapshot, written every Monday 00:00 (DEFAULT_TIMEZONE) */
export const leagueWeek = pgTable("league_week", {
  weekStart: date("week_start").notNull(),
  track: trackEnum("track").notNull(),
  userId: userRef(),
  tier: smallint("tier").notNull(),
  groupNo: smallint("group_no").notNull().default(1),
  xp: integer("xp").notNull(),
  finalRank: smallint("final_rank").notNull(),
  newTier: smallint("new_tier").notNull(),
}, (t) => [primaryKey({ columns: [t.weekStart, t.track, t.userId] })]);
