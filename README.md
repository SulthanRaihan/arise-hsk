<p align="center">
  <img src="docs/images/logo.png" alt="升 Arise" width="260">
</p>

<p align="center"><b>HSK 4 practice for a small study group</b> — flashcards, reading, listening, writing with
AI feedback, mock exams and weekly leagues. Indonesian interface, self-hosted on one laptop.</p>

<p align="center">
  <img src="docs/images/home.jpg" alt="Home" width="200">
  <img src="docs/images/flashcard.jpg" alt="Flashcard" width="200">
  <img src="docs/images/reading.jpg" alt="Reading" width="200">
</p>
<p align="center">
  <img src="docs/images/writing.jpg" alt="Writing task" width="200">
  <img src="docs/images/writing-feedback.jpg" alt="Writing feedback" width="200">
  <img src="docs/images/league.jpg" alt="Weekly league" width="200">
</p>

## What's inside

| | |
|---|---|
| **卡 Flashcard** | 1,000 HSK 4 words with Indonesian meanings, examples and usage notes. Spaced repetition (FSRS) or free browsing, decks per textbook lesson or vocabulary page, typing mode, stroke order, audio. |
| **读 Reading** | The five HSK 4 阅读 question types in the official 样卷 format, with explanations and pinyin. |
| **听 Listening** | 听力 parts 1 and 2, read aloud by the browser's Chinese voice, transcript after answering. |
| **写 Writing** | A sentence about a photo with one word, or a paragraph on a topic with 6–8 words. Graded by AI: correction with pinyin, every mistake explained in Indonesian, a tip and a model answer. |
| **考 Mock exam** | All 70 items in the real layout and timing (听力 25 min, 阅读 30 min, 书写 25 min), scored out of 300. |
| **榜 Leagues** | Weekly leaderboard per track, eight tiers from Bronze to Crown, XP, streaks and a daily goal. |

Also: a weak-word deck that collects what you got wrong everywhere, statistics, and a history of every
answer.

## Stack

```
apps/web         Next.js 16 — every page; /api/* proxied to the API (same origin)
apps/api         Hono + Better Auth — REST under /api/v1, auth under /api/auth
apps/worker      pg-boss worker: writing grading, nightly bank refill, weekly leagues; question generators
packages/db      Drizzle schema, migrations, vocabulary seed
packages/shared  rules in one file (XP, quota, tiers, categories) + zod schemas
infra/           Caddy config, daily pg_dump script
scripts/server.sh  start / stop / update / logs / backup on the server
```

Postgres 16, Ollama (local LLM on the GPU), Caddy, all in Docker Compose. Rules live in
`packages/shared/src/config.ts`; change numbers there, not in the API.

## Run it on a server

**Step-by-step guide (Indonesian): [docs/DEPLOY.md](docs/DEPLOY.md).** One Linux machine with Docker runs
everything; friends open `https://<machine>.<tailnet>.ts.net` through Tailscale Funnel, with no router ports
opened. Day to day:

```bash
./scripts/server.sh status     # what is running, and whether the site answers
./scripts/server.sh stop       # stop everything (data stays)
./scripts/server.sh start      # start again
./scripts/server.sh update     # pull from GitHub, rebuild, restart
```

Everything starts by itself after a reboot.

## Develop (macOS)

Needs Node, pnpm and a Docker engine (Colima here).

```bash
colima start --cpu 4 --memory 6        # Docker engine (once per boot)
cp .env.example .env                    # fill POSTGRES_PASSWORD, DATABASE_URL, BETTER_AUTH_SECRET
pnpm install
pnpm db:up                              # postgres + backup containers
pnpm db:migrate
pnpm db:seed                            # HSK 1–4: 2,000 words + English glosses
pnpm db:lessons                         # New HSK Course 4A: word → lesson (adds 33 textbook-only words)
pnpm db:enrich                          # owner only: Indonesian meanings + examples via `claude -p`
pnpm dev                                # API :8787 + web http://localhost:3000 + worker
```

Checks: `pnpm typecheck`, `pnpm test`. For writing grading locally, run Ollama on the Mac
(`ollama pull qwen2.5:7b`) with `OLLAMA_URL=http://localhost:11434/v1`.

## Flashcards

Two modes, both with the same decks and a shuffle switch:

- **Hafalan** — spaced repetition (FSRS). Due cards first, then up to 20 new words a day per direction;
  "+10 kata baru" raises today's limit for one session. Ratings give XP.
- **Jelajah** — read a deck like a book (forward/back, swipe on phones). Changes no schedule and gives no XP.

Decks: all HSK 4 (syllabus order), New HSK Course 4A lessons 1–10, the 21 pages of the vocabulary PDF
(48 words a page, syllabus order — computed, not stored), and weak words (forgotten ≥2×). Several lessons
or pages can be picked together into one practice (`lesson:2,5` / `page:1,3,4`).

Shortcuts: Space / ↑ ↓ flip · ← → previous/next (Jelajah) or Lupa/Bisa (Hafalan) · 1–4 rate · S audio ·
R reshuffle · Home/End · Esc back.

Lesson data: `packages/db/data/hsk4a-lessons.ts`, typed from the book's 词语表 (pp. 120–126). Words marked `*`
(beyond the syllabus) that the syllabus data lacks are added with `hsk_level = 0` so lesson decks are complete;
they appear only in lesson decks.

## Reading question bank (`pnpm bank:generate`)

Questions are made ahead of time by the owner, never on a user's request:

```bash
pnpm bank:generate --category all --count 6            # every reading type
pnpm bank:generate --category reading_p3 --count 10    # one type
pnpm bank:generate --category reading_p2_short --count 2 --dry   # print, save nothing
```

Each question passes, in order: zod shape → structure and length rules of the official 样卷 (one gap per
item, distractor unused, P3 never in A-B-C-D order, text lengths) → HSK 1–4 vocabulary check (characters
outside every HSK 1–4 word, ≤ 2%) → blind solve (Claude answers without the key; any disagreement or doubt
rejects it). Rejections are retried up to 3 rounds with the reasons fed back. Answer letters and option order
are shuffled by code, not by the model.

Serving (API): 10 new items per category per day, counted per item; then 30% unseen / 70% review (last
answered wrong first). XP: 2 per correct item, once per question per day. 2 reports pull a question
(`status = flagged`).

## Writing

Two tasks: a sentence about an Unsplash photo with one HSK 4 word (exam items 65–69), and a paragraph of
≥ 80 characters on a topic with 6–8 words (prep for item 70). Paragraph tasks are built on the fly from the
~100 topics in `packages/shared/src/writing-topics.ts`; there is no paragraph bank to fill.

Grading has three stages:

1. **Instant check** in the API (no AI): Chinese characters and punctuation only, target word present,
   length. Clear mistakes are rejected at once.
2. **AI grade** in the worker, through the pg-boss queue: a corrected version with as few changes as
   possible, a score (paragraphs: four 0–25 aspects), whether the sentence fits the photo.
3. **Explain pass** (local model only): the code diffs the answer against the correction and asks the
   model, in Indonesian, to explain each change and give one tip. A small model does this narrow job far
   better than listing its own errors.

Code keeps the result honest whatever the model says:

- the most common HSK 4 slips (很 + adjective + 了, a missing 都 after 每) are fixed in code, and they and
  是 + adjective get a fixed, correct explanation;
- a sentence that does not fit the photo scores at most 40; a paragraph's vocabulary score follows the
  share of target words used; each change costs grammar points;
- all Chinese output is converted to simplified characters (opencc-js); explanations that drift into
  Chinese are dropped; a "correction" that adds a whole new sentence is ignored.

The result shows the correction with pinyin, each change with its label and explanation, a tip and a model
answer. 85+ green, 60–84 yellow, below red.

**Who grades** is decided on the server from the account: `OWNER_EMAIL` → the owner's `claude -p`;
everyone else → `OLLAMA_URL` (OpenAI-compatible, `OLLAMA_MODEL`, default `qwen2.5:7b`). Leave
`OWNER_EMAIL` empty when the server cannot reach Anthropic, and everyone is graded by Ollama. If no grader
is available the answer is stored and the model answer is shown, with no XP.

The worker also refills the reading bank at 03:00 (`BANK_CRON`, `BANK_COUNT`); this needs Claude.

Picture questions: create a free app at https://unsplash.com/developers, put its Access Key in
`UNSPLASH_ACCESS_KEY`, then `pnpm bank:pictures --count 10`. Photos are hotlinked with photographer credit.

## Practice extras

- **Kata lemah** — wrong answers in Reading P1 (the right word and the one picked), words a writing answer
  missed, and cards forgotten ≥2× go into the weak deck (`weak_word`). Two good reviews take a word out; a card
  reviewed in the last 10 minutes is skipped so the deck can't loop.
- **Statistik** (`/stats`) — XP per day, HSK 4 vocabulary progress, cards coming due, Reading accuracy and Writing scores.
- **Listening** (`/listening`) — HSK 4 听力 parts 1 and 2 (`listening_p1`, `listening_p2`), generated like the
  reading bank. The audio is the browser's Chinese voice (male/female where the system has both); "Pelan"
  slows it down. The transcript with pinyin shows after answering. Counts toward the Reading league.
- **Simulasi ujian** (`/mock`) — the official layout: 听力 1–32 (25 min), 阅读 33–64 (30 min), 书写 65–70 (25 min),
  built from the bank with unseen questions first. Progress and timer survive a reload. Scores are 0–100 per
  section (writing = 60% picture sentences + 40% essay), 300 total, pass at 180. Writing is graded after
  submitting; the result page updates by itself.
- **Flashcard extras** — typing mode (type the pinyin or hanzi, then the suggested rating; tone marks, tone
  digits or no tones all accepted) and stroke order (pen button or W) using hanzi-writer.

Stroke data: one JSON per character in `apps/web/public/hanzi/` (1,239 characters, every one in the
vocabulary), copied from `hanzi-writer-data` so the app never fetches from a CDN.

## Leagues

One ladder per track (Flashcard, Reading, Writing), 8 tiers from Perunggu to Mahkota (Crown). Everyone in the same
tier and track competes for a week (Monday 00:00, `DEFAULT_TIMEZONE`). Weekly XP = the track's XP + the
daily-goal bonus. At the end: top 3 move up and earn a medal, bottom 2 move down (only in groups of 5+,
never from Perunggu), anyone with 0 XP stays. The worker settles each week on Monday and catches up on
start; results are kept in `league_week`. Rules: `LEAGUE` in `packages/shared/src/config.ts`.

## Vocabulary content (`pnpm db:enrich`)

Generates the Indonesian meaning, a concise English meaning, 2 example sentences and a usage note per
word with the owner's own `claude -p` login, validates them (each sentence must contain the word, ids
must match) and stores them statically. Re-runnable: only words still missing content are processed.

- One-time: `claude auth login` (Claude Pro). Usage counts against the Pro plan's limits; the dollar figure the
  script prints is the CLI's API-price estimate, not a charge (keep "extra usage" off in claude.ai settings).
- The script starts the CLI with `--strict-mcp-config --disable-slash-commands --setting-sources project`
  and a short `--system-prompt`. Without these, every call also carries the user's MCP servers, skills and
  plugins (~160k tokens): measured $0.65 vs $0.02 for the same 5 words.
- Options: `--limit 20`, `--ids 1001,1385`, `--level 4` (`--level 0` = textbook-only words), `--batch 20`, `--concurrency 3`, `--model sonnet`, `--force`.

## Data sources and credits

- UI effects: [Sakuga VFX](https://github.com/finktheartist/sakuga-vfx) (MIT), vendored in
  `apps/web/public/sakuga-vfx/` and driven from `apps/web/lib/fx.ts`. Icons: [Lucide](https://lucide.dev) (ISC).
- Pinyin in explanations: [pinyin-pro](https://github.com/zh-lx/pinyin-pro) (MIT), grouped by word with the HSK 1–4
  list in `packages/shared/src/hsk-words.ts`.

- Stroke order: [Hanzi Writer](https://hanziwriter.org) (MIT) and its data from
  [Make Me a Hanzi](https://github.com/skishore/makemeahanzi) (Arphic Public License).
- Vocabulary: [hsk-3.0-vocabulary-dataset](https://github.com/uranbekanarbaev/hsk-3.0-vocabulary-dataset)
  (transcription of the HSK syllabus, Nov 2025, © Center for Language Education and Cooperation).
  Downloaded at seed time from a pinned commit, not stored in this repo.
- English glosses: [CC-CEDICT](https://cc-cedict.org), CC BY-SA 4.0. Credit it in the app's about page.

## Rules that must not break

- `answer_key` is never sent to the client.
- Quotas are counted per item, not per set.
- Never commit `.env` or Claude credentials.
- Friends' writing is never graded through the owner's Claude Pro login (Anthropic's terms); only the
  owner's own submissions use `claude -p`, everyone else goes to the local Ollama model.
