/**
 * Arise rules in one place (PRD: "Nilai awal (bisa diubah di config)").
 * Change numbers here; the API, worker and tests all read from this file.
 */

export const TRACKS = ["flashcard", "reading", "writing"] as const;
export type Track = (typeof TRACKS)[number];

export const CATEGORIES = [
  "reading_p1_sentence", // 33–37 选词填空 (sentences)
  "reading_p1_dialog", //   38–42 选词填空 (dialogues)
  "reading_p2_short", //    43–50 阅读理解, 1 text → 1 question
  "reading_p2_long", //     51–57 阅读理解, 1 text → 2–3 questions
  "reading_p3", //          58–64 选句填空
  "writing_picture", //     65–69 看图，用词造句
  "writing_vocab_set", //   F3 paragraph with 6–10 target words (prep for question 70)
  "listening_p1", //        1–14 听力 short dialogue → 1 question
  "listening_p2", //        15–32 听力 longer dialogue or passage → 1–2 questions
] as const;
export type Category = (typeof CATEGORIES)[number];

// listening counts toward the Reading league (the PRD has three leagues)
export const categoryTrack = (c: Category): Track => (c.startsWith("writing") ? "writing" : "reading");

/** Flashcard ratings (FSRS): 1 Lupa, 2 Susah, 3 Bisa, 4 Gampang */
export const RATINGS = { again: 1, hard: 2, good: 3, easy: 4 } as const;
export type Rating = 1 | 2 | 3 | 4;

/** Flashcards (PRD F2). Due cards always come before new ones. */
export const FLASHCARD = {
  newPerDay: 20, // new words introduced per day, per direction
  sessionSize: 20, // cards fetched per batch
  weakMinLapses: 2, // "kata lemah" deck: forgotten at least this many times
  maxNewCap: 200, // "tambah kata baru" can raise today's new-word limit up to this
  pdfPageSize: 48, // HSK4-vocabulary.pdf (CHSK 新词汇表): 48 words per page, 21 pages, syllabus order
  book: "4A", // New HSK Course 4A, lessons 1–10
  requestRetention: 0.9, // FSRS target recall
  learnAheadMinutes: 20, // learning cards due within this window are shown in the current session
} as const;
export const DIRECTIONS = ["hanzi_to_meaning", "meaning_to_hanzi"] as const;
export type Direction = (typeof DIRECTIONS)[number];

/** PRD "XP & liga mingguan" table */
export const XP = {
  flashcardGoodOrEasy: 1, // per card rated Bisa/Gampang
  readingItemCorrect: 2, // per correct reading item
  writingPictureDivisor: 10, // score ÷ 10, max 10
  writingPictureMax: 10,
  paragraphDivisor: 5, // score ÷ 5, max 20
  paragraphMax: 20,
  dailyGoalBonus: 5, // once per day when the daily goal is reached
  dailyGoalDefault: 20, // default daily goal in XP (user can change it)
} as const;

/** PRD "Kuota & bank soal" */
export const QUOTA = {
  newItemsPerDay: 10, // per user, per category, counted per item
  afterQuotaNewShare: 0.3, // 30% unseen, 70% review (previously wrong first, then least recently seen)
  writingMinChars: 80, // instant check for paragraph practice (F3)
  writingGrade: { correct: 85, almost: 60 }, // ≥85 green, 60–84 yellow, <60 red
  reportsToFlag: 2,
} as const;

/**
 * Weekly leagues — the 8 tiers designed in the prototype (kept on purpose; the PRD
 * originally deferred tiers). One ladder per track. Players in the same tier and track
 * compete together each week (Monday 00:00, DEFAULT_TIMEZONE).
 * Counts are tuned for a small group (5–20 people) instead of the prototype's 30-player leagues.
 */
export const TIERS = [
  // lowest → highest
  { id: "bronze", name: { en: "Bronze", id: "Perunggu" } },
  { id: "silver", name: { en: "Silver", id: "Perak" } },
  { id: "gold", name: { en: "Gold", id: "Emas" } },
  { id: "platinum", name: { en: "Platinum", id: "Platinum" } },
  { id: "diamond", name: { en: "Diamond", id: "Berlian" } },
  { id: "owl", name: { en: "Fiery Owl", id: "Burung Hantu Api" } },
  { id: "legend", name: { en: "Legend", id: "Legenda" } },
  { id: "crown", name: { en: "Crown", id: "Mahkota" } },
] as const;
export type TierId = (typeof TIERS)[number]["id"];

export const LEAGUE = {
  promoteTop: 3, // top 3 move up (and get a badge, as in the PRD); Legend has no promotion
  demoteBottom: 2, // bottom 2 move down (never from Bronze)
  minGroupForDemotion: 5, // tiny groups never demote
  // a week with 0 XP = not taking part: no promotion, no demotion
} as const;

/** New HSK Course 4A (新HSK教程 4上), 目录 pp. IX–XI */
export const LESSONS_4A = [
  { n: 1, zh: "我们来中国学习了", id: "Kami datang ke Tiongkok untuk belajar" },
  { n: 2, zh: "租到了合适的房子", id: "Sudah dapat sewa rumah yang cocok" },
  { n: 3, zh: "手机扫一下", id: "Pindai saja pakai HP" },
  { n: 4, zh: "很高兴能帮到你", id: "Senang bisa membantumu" },
  { n: 5, zh: "“不怕辣”和“怕不辣”", id: "\"Tidak takut pedas\" vs \"takut tidak pedas\"" },
  { n: 6, zh: "我陪你去看病", id: "Aku temani kamu ke dokter" },
  { n: 7, zh: "在工作中学习", id: "Belajar sambil bekerja" },
  { n: 8, zh: "该放松时就放松", id: "Santai saat waktunya santai" },
  { n: 9, zh: "遇见你，刚刚好", id: "Bertemu denganmu, pas sekali" },
  { n: 10, zh: "南方不懂北方的冷", id: "Orang selatan tak paham dinginnya utara" },
] as const;
