# Merge plan: yt-sub-digest → youtube-daily-digest

Decided 2026-12-20:

- **Base project:** `youtube-daily-digest` (this repo). `yt-sub-digest` is ported in and then archived.
- **Ranking:** local AI server first; **Claude only when it can't be reached**. (2026-12-21: the local server at `192.168.128.230:11434` is an OpenAI-compatible `llama-server`, not Ollama, so the local ranker calls `/v1/chat/completions` with a JSON schema; LangChain was removed.)
- **Storage:** MongoDB for everything. SQLite + Drizzle (this repo) and raw SQLite (yt-sub-digest) are retired. Local Mongo: `docker compose up -d mongo` on `127.0.0.1:27027`.

Open decision: **hosting** (long-lived Docker server vs AWS Lambda + scheduler). See Phase 6.

---

## Target shape

| Area | Result |
|---|---|
| Video sources | `topic` (YouTube search, existing) + `subscriptions` (OAuth, from yt-sub-digest) |
| Ranking | One ranker for both sources (relevance score, English check, summary, tags, category / sub-category): Ollama first, Claude when Ollama is unreachable |
| Learning | Ratings feed channel, keyword and category scores; scores and user overrides are passed to Claude as hints |
| Curation | Block / unblock video or channel, recategorize, mark as Short, unsubscribe |
| Queue | Existing Angular queue (drag-drop, auto-advance) + "create YouTube playlist" from yt-sub-digest |
| Delivery | Email (Resend) + Telegram |
| API | Elysia, `/v1` prefix, OpenAPI, `/health` + `/ready` |
| Data | MongoDB (`mongodb@^7`), repositories behind DI, TypeBox parse-on-read |

---

## Phase 1: Ranker with Ollama first, Claude fallback

**Files:** `src/ranking/ranker.mts` (new: interface + fallback), `src/ranking/ollama.mts` (keep, extend), `src/ranking/claude.mts` (new), `src/jobs/run-topic.mts`, `src/env.mts`, `package.json`

### 1a. One interface, two providers

- `IVideoRanker` (in `src/ranking/interfaces/i-video-ranker.mts`): `rankBatch(videos, hints): Promise<RankedVideo[]>`.
- `OllamaRanker` (existing `ollama.mts`, extended with the category fields) and `ClaudeRanker` both implement it and share **one output schema** and **one system prompt**, so results are comparable whichever ran.
- `FallbackRanker` wraps them and is what the jobs get from DI.

### 1b. When to fall back

Fall back to Claude **only when the local server cannot be reached**, not when Ollama answers badly:

| Ollama result | Action |
|---|---|
| Connection refused, DNS failure, `fetch failed`, connect timeout | Use Claude |
| Ollama answers but the model is missing / returns 5xx | Use Claude (server up but unusable) |
| Ollama answers with invalid or low-quality output | Retry Ollama once; do **not** switch to Claude |

- **Pre-flight at run start:** `GET {OLLAMA_BASE_URL}/api/tags` with a short timeout (about 3 s). Unreachable → the whole run uses Claude, so a down server costs one check, not one timeout per batch.
- **Mid-run:** if a batch hits a connection error, that batch and the rest of the run switch to Claude.
- Record which provider ranked each run (`runs.ranker = 'ollama' | 'claude'`), log the switch with the reason, and show it in run stats.
- `RANKER_FALLBACK=claude|none` env switch (default `claude`), so the fallback can be turned off.

### 1c. Claude provider

1. `bun add @anthropic-ai/sdk`. Keep `@langchain/ollama` for the local provider (or call Ollama's HTTP API directly and drop LangChain/LangGraph; LangGraph is not needed for this).
2. Env: keep `OLLAMA_MODEL` / `OLLAMA_BASE_URL`; add optional `CLAUDE_MODEL` (default `claude-opus-5-5`). Credentials resolve from the environment (`ANTHROPIC_API_KEY` on a server; `ant auth login` locally). Missing Claude credentials + Ollama down → the run fails with a clear error.
3. Rank **in batches** (about 25 videos per request, as yt-sub-digest does) instead of one call per video. Fewer requests, and the system prompt + hints get cached.
4. Request shape:
   - `model: env.CLAUDE_MODEL`, `output_config: { effort: 'low', format: <JSON schema> }`. Structured output replaces yt-sub-digest's "repair truncated JSON" code.
   - Opus 5.5 thinking cannot be turned off; `low` effort keeps classification cheap. Re-check quality at `medium`.
   - Stable system prompt (English-only rule, preferences, category taxonomy) with `cache_control: { type: 'ephemeral' }`; per-batch video list after it.
   - Server-side refusal fallback: `betas: ['server-side-fallback-2026-07-01']`, `fallbacks: 'default'`.
   - Check `stop_reason` (`refusal`, `max_tokens`) before reading content.
   - Typed SDK errors (`Anthropic.RateLimitError`, …), no string matching. The SDK already retries twice.
5. Output per video: `isEnglish`, `relevanceScore` (0–10), `summary`, `reason`, `tags[]`, `parentCategory`, `subCategory`.
6. Keep `scoreByRules` in `src/ranking/rules.mts`; final score = Claude score blended with rule and learned scores.
7. Tests: `bun test` with the Anthropic client injected and stubbed. No real API calls in tests.

**Optional later:** the Message Batches API halves the cost and suits a nightly job, but it does not accept `fallbacks`. Decide after measuring the daily volume.

## Phase 2: Subscription source

**From:** `yt-sub-digest/src/auth/*`, `src/youtube/subscriptions.mts`, `src/youtube/videos.mts`

1. Port the OAuth flow (`auth` script) and token storage. Keep `client_secret.json` and tokens git-ignored.
2. Add a `sources` concept: `topic` (existing `topics` / `topic_queries`) and `subscriptions`.
3. Port "yesterday's uploads from subscribed channels" (batched, 10 channels per request).
4. Store results in the `videos` / `runs` collections with a `source` field.

## Phase 3: Move storage to MongoDB (do before Phases 2, 4 and 5)

Do this right after Phase 1, so new features are written against Mongo once rather than against SQLite and then ported.

### 3a. Driver and connection

- `mongodb@^7`; `mongodb-memory-server@^11` for tests. Never downgrade to v6.
- Bun 1.3.x + `bson@7` breaks on `isBuildingSnapshot`: add the runtime shim and load `mongodb` / `mongodb-memory-server` by dynamic import after it (see `~/.claude/docs/mongodb.md`).
- Replace the unused `src/repository/mongo.mts` helper with a DI-registered client: `MONGO_URI` / `MONGO_DB` validated in `env.mts`, connect on boot, close on shutdown, `/ready` pings Mongo.

### 3b. Collections

| Collection | Replaces | Notes |
|---|---|---|
| `topics` | `topics` + `topic_queries` | Queries embedded as an array |
| `videos` | `videos` | Keyed by YouTube video id; `source`, `parentCategory`, `subCategory`, `isShort`, `defaultLanguage`, ranking result (`score`, `summary`, `tags`, `ranker`) |
| `runs` | `runs` + `run_videos` | Video ids embedded per run (or a `runVideos` collection if a run gets large) |
| `ratings` | both repos' `ratings` | |
| `preferences` | `channel_preferences`, `keyword_preferences`, `channel_scores`, `category_scores` | One document per kind + key |
| `blocks` | yt-sub-digest blocked video/channel lists | `{ type: 'video' \| 'channel', id }`, unique index |
| `overrides` | yt-sub-digest category and Shorts overrides | |
| `queue` | both repos' watch queue | Ordered by `position` |
| `oauthTokens` | yt-sub-digest token file | YouTube OAuth tokens |

- Indexes created at boot (`createIndexes`): unique on `videos.videoId`, `blocks.{type,id}`; `runs.startedAt`; `ratings.videoId`.
- Every read is parsed with a TypeBox schema (`Value.Parse`); types come from `Static<typeof schema>` in `types/`.
- Repositories own all Mongo access (try/catch in the repository layer); services never touch collections.

### 3c. Remove SQLite / Drizzle

- Delete `src/repository/db.mts`, `schema.mts`, `migrate.mts`, `migrations/`, `drizzle.config.ts`; remove `drizzle-orm`, `drizzle-kit` and the `db:*` scripts (keep a `db:seed` that seeds Mongo).
- Rewrite `src/repository/stats.mts` as Mongo aggregations.
- Port `src/api/__tests__` to `mongodb-memory-server`.

### 3d. Data import (one-off)

- Script `src/scripts/import-sqlite-to-mongo.mts` that reads **this repo's** SQLite database and **yt-sub-digest's** SQLite database and writes the collections above. It is safe to run twice (upserts on natural keys).
- Run it once, check the counts against both sources, then archive both SQLite files.

## Phase 4: Curation and queue features

New Elysia routes under `/v1` (with OpenAPI docs and tests), replacing yt-sub-digest's hand-rolled `switch` router:

| yt-sub-digest | New route |
|---|---|
| `/block`, `/unblock`, `/manage` | `POST /v1/blocks`, `DELETE /v1/blocks/:id`, `GET /v1/blocks` |
| `/recategorize` | `PATCH /v1/videos/:id/category` |
| mark as Short | `PATCH /v1/videos/:id/short` |
| `/unsubscribe` | `POST /v1/channels/:id/unsubscribe` |
| `/queue/create-playlist` | `POST /v1/queue/playlist` |
| `/digest` | `GET /v1/digests/latest` |

Angular: a "Manage" page (blocks and overrides), category filter and recategorize action on the videos page, "Create YouTube playlist" button in the queue panel.

## Phase 5: Delivery

1. Use yt-sub-digest's digest HTML (categories, live badges) as the template in `src/digest/render.mts`.
2. Port `notify/telegram.mts`; send email and Telegram from one `notify` service resolved through DI.

## Phase 6: Scheduling and hosting (decision needed)

- **Option A: Docker server.** API + UI + an in-process daily schedule (croner, 5 AM Central). Simplest; one deployable.
- **Option B: AWS.** Reuse yt-sub-digest's Terraform (ECR, Lambda, EventBridge Scheduler, S3) for the nightly job; API + UI hosted separately. Needs a resource prefix chosen per the AWS naming rules before anything is created.

## Phase 7: Flutter mobile app with full web parity + in-app YouTube player

`mobile/` already exists (Flutter, Riverpod, Dio, go_router) but covers only **topics** and **videos**, and opens videos outside the app with `url_launcher`. It talks to the same `/v1` API as the Angular app; no mobile-only endpoints.

### 7a. Feature parity with the web app

| Web feature | Mobile today | Work |
|---|---|---|
| Topics + queries CRUD | Yes | Keep; re-check against Phase 3 API shapes |
| Videos list, filters | Partly | Add the web filters (source, category, Shorts, rating, date) |
| Rate a video | No | Rating buttons on tile and in player |
| Watch queue: add, remove, reorder (drag), clear | No | `ReorderableListView`; same API as the web queue panel |
| Auto-advance through the queue | No | Driven by the player's "ended" event (7b) |
| Create YouTube playlist from queue | No | Calls `POST /v1/queue/playlist` |
| Runs history + stats | No | Runs screen with ranker used (`ollama` / `claude`), counts |
| Block / unblock, recategorize, mark as Short, unsubscribe | No | Long-press / swipe actions on a video; "Manage" screen for blocks and overrides |
| Latest digest | No | Digest screen (category sections) |
| Ranker / server status | No | Small status chip from `/ready` |

Structure stays feature-first: `lib/features/{topics,videos,queue,player,runs,manage,digest}/` each with `models/`, `providers/`, `screens/`, `widgets/`.

### 7b. In-app YouTube player

- Package: **`youtube_player_iframe`** (wraps YouTube's official IFrame Player API, the same API the web app moved to in `c7fa100`). Pin the newest version at implementation time.
- `PlayerScreen` (full screen, landscape-capable) + a mini-player that stays docked above the bottom navigation while browsing.
- Queue playback: load the queue's video ids into the controller; on the `ended` state go to the next item (mirrors the web auto-advance). Next / previous / jump-to from the queue sheet.
- Tapping a video in any list plays it in-app; "Open in YouTube" (`url_launcher`) stays as a secondary action.
- Rate, add to queue and block are available from the player.
- **YouTube terms:** playback must stay in the visible embedded player: no background or screen-off audio, no ad stripping. The app does not try to do either.
- Platform setup: Android `INTERNET` permission + hardware acceleration; iOS builds run on the LAN Mac mini (`mini-worker`) over SSH.

### 7c. Shared rules

- API base URL per environment through `--dart-define` (`API_BASE_URL`); emulator → LAN API during development.
- If the API is reachable from outside the LAN (Phase 6), add sign-in first: Auth0 **Native** application, Authorization Code + PKCE, no client secret.
- Tests: `flutter test` for providers and widgets (queue reorder, auto-advance next-item logic, filters); `flutter analyze` clean.

## Phase 8: Convention cleanup (do with the merge)

- zod → TypeBox (`t` in Elysia routes, `Value.Parse()` for env and parse-on-read).
- pino → Winston for backend logging.
- Latest TypeScript at the time of the work; ESLint clean.

## Done when

- One nightly run covers topics + subscriptions, ranked by Claude, delivered by email + Telegram.
- Every yt-sub-digest feature has a `/v1` route, a test and a UI entry point.
- All data in MongoDB; no SQLite or Drizzle left in the code.
- The Flutter app does everything the web app does and plays videos (and the queue, with auto-advance) in the in-app YouTube player.
- yt-sub-digest data imported; that repo archived.
