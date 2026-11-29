# 升 Arise

HSK 4 (HSK 3.0) practice for a small group: flashcards with spaced repetition, Reading and Writing
questions in the official 样卷 format, XP, streaks and weekly leagues (Bronze → Crown, one ladder
each for Flashcard, Reading and Writing).

The full product spec is the PRD (`../caffe-design-quizzone/Arise — PRD & Desain Teknis MVP rev.pdf`).

## Status

| PRD step | State |
|---|---|
| 1. docker-compose: Postgres 16 + daily backup | done |
| 2. Monorepo, Better Auth, vocabulary seed | done — HSK 4 + 4A lesson words have Indonesian meanings, 2 examples, usage note |
| 3. Flashcards + ts-fsrs, XP, streak, daily goal | done (web) — see "Flashcards" below |
| 4. Question bank + Reading (5 types, quota, report) | done (web) — nightly pg-boss job comes with the server deploy |
| 5. Writing: picture sentences + paragraph practice, two-stage grading | done (web) — picture bank needs an Unsplash key |
| 6. Weekly leagues: 8 tiers × 3 tracks, Monday settlement, medals | done (web) |
| Extra: weak-word deck, stats, mock test, stroke order, typing mode, listening | done (web) — see "Practice extras" below |
| 7. Mobile (Expo) | later |

## Layout

```
apps/web         Next.js 16 — login, home, flashcards; /api/* proxied to the API (same origin)
apps/api         Hono + Better Auth — REST under /api/v1, auth under /api/auth
apps/worker      pg-boss worker: writing grading + nightly bank refill; question generators
packages/db      Drizzle schema, migrations, vocabulary seed
packages/shared  rules in one file (XP, quota, tiers, categories) + zod schemas
infra/backup     daily pg_dump script
```

Rules live in `packages/shared/src/config.ts`. Change numbers there, not in the API.

## Dev setup (macOS)

Already installed on the dev Mac: Node, pnpm, Colima (Docker engine), docker, docker compose.

```bash
colima start --cpu 4 --memory 6        # Docker engine (once per boot)
cp .env.example .env                    # then fill POSTGRES_PASSWORD, DATABASE_URL, BETTER_AUTH_SECRET
pnpm install
pnpm db:up                              # postgres + backup containers
pnpm db:migrate
pnpm db:seed                            # HSK 1–4: 2,000 words + English glosses
pnpm db:lessons                         # New HSK Course 4A: word → lesson (adds 33 textbook-only words)
pnpm db:enrich                          # owner only: Indonesian meanings + examples via `claude -p` (see below)
pnpm dev                                # API :8787 + web http://localhost:3000
```

Checks: `pnpm typecheck`, `pnpm test`.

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

Two tasks: a sentence about an Unsplash photo with one HSK 4 word (65–69), and a paragraph of ≥ 80
characters on a topic with 6–8 words the user met this week (prep for 70).

1. Instant check in the API (no AI): Chinese characters and punctuation only, target word present,
   length. Clear mistakes are rejected at once.
2. AI grade in the worker, through the pg-boss queue: corrected text + pinyin, typed mistakes, one tip,
   an example answer; paragraphs get four 0–25 aspects. 85+ green, 60–84 yellow, below red.

Who grades is decided on the server from the account: `OWNER_EMAIL` → `claude -p`; everyone else →
`OLLAMA_URL` (OpenAI-compatible, `OLLAMA_MODEL`, default `qwen2.5:7b`). If neither is available the
answer is stored and the example answer is shown, with no XP.

The worker (`pnpm dev` starts it) also refills the reading bank at 03:00 (`BANK_CRON`, `BANK_COUNT`).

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

## Server (Arch Linux)

**Step-by-step deploy (Indonesian): [docs/DEPLOY.md](docs/DEPLOY.md)** — Docker image for web/api/worker,
Caddy on 127.0.0.1:8080, Ollama on the GPU, Tailscale Funnel for public HTTPS, `scripts/server.sh` for daily use.

Host needs only: `docker`, `docker-compose`, `openssh`, a firewall.

```bash
sudo pacman -S --needed docker docker-compose docker-buildx openssh ufw git
sudo systemctl enable --now docker sshd ufw
sudo usermod -aG docker $USER            # log out/in afterwards
sudo ufw default deny incoming && sudo ufw allow ssh && sudo ufw enable
```

Keep the laptop awake with the lid closed: set `HandleLidSwitch=ignore` (and `HandleLidSwitchExternalPower=ignore`)
in `/etc/systemd/logind.conf`, then `sudo systemctl restart systemd-logind`.
SSH: key-only (`PasswordAuthentication no` in `/etc/ssh/sshd_config`). Read the Arch news before `pacman -Syu`,
and take a backup before big updates.

Friends reach the server through Tailscale or a Cloudflare Tunnel; no router ports are opened.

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
