# YouTube Daily Digest API v2 (MongoDB + Auth0)

Base URL (local): `http://localhost:3101`. OpenAPI UI: `/swagger`.

## Auth

- Every `/v1/*` route needs `Authorization: Bearer <Auth0 access token>`; otherwise **401** `{ "error": "Unauthorized" }`.
- Tenant `auth-mgmt-it.us.auth0.com`, audience **`https://api.youtube-digest.local`**, RS256.
- Web SPA client id `FIr3lFshX2AfM3uaNDn1uk1JRuVdSkeo` (callback/logout `http://localhost:4200`).
- Mobile Native client id `gZ9YYmEUV7r0dIVc4NWJyFcytGky2s5O`, Android callback
  `ytdigest://auth-mgmt-it.us.auth0.com/android/ai.dsylvester.digest/callback` (scheme `ytdigest`).
- Sign-in methods: email/password (invite-only connection `youtube-digest-users`) and Google (the owner's emails in the
  Action's `ALLOWED_EMAILS`, plus anyone invited from Manage > Users; see `docs/user-invites.md`).
- **Each user has their own feed.** Topics, runs, videos (the ones the caller's runs found), the digest, blocks, stats,
  learned preferences and the YouTube connection all belong to the signed-in user. Another user's ids read as 404 (or
  an empty list). A revoked invite gets **401** on every route at once.
- Namespaced claim in tokens: `https://api.youtube-digest.local/email`.
- Public routes: `GET /health`, `GET /ready`, `GET /swagger`, `GET /rate` (signed email links), `GET /oauth/google/callback`,
  `POST /v1/access/check` (shared-secret header; for the Auth0 Action).

## Conventions

- Ids are strings (topic/query/rating/queue ids are Mongo ObjectId hex; video ids are YouTube ids; run ids are UUIDs).
- Booleans are real booleans (`isActive`, `isShort`, `includedInEmail`), not 0/1.
- Dates are ISO-8601 UTC strings.
- Errors: `{ "error": string, "message"?: string }` with 400 (validation), 401, 404, 503 (database down).

## Types

```ts
type TopicQuery = { id: string; queryText: string; priority: number; isActive: boolean };
type Topic = { id: string; ownerId: string; name: string; slug: string; isActive: boolean; maxAgeDays: number | null; queries: TopicQuery[]; createdAt: string };
type TopicWithStats = Topic & { videoCount: number; lastRun: Run | null };
type Video = {
  videoId: string; title: string; description: string; channelId: string | null; channelTitle: string | null;
  publishedAt: string; url: string; thumbnailUrl: string | null; firstSeenAt: string; isShort: boolean;
  defaultLanguage: string; source: 'topic' | 'subscription'; parentCategory: string | null; subCategory: string | null;
};
type VideoWithRating = Video & { rating: number | null };
type Run = {
  id: string; source: 'topic' | 'subscription'; topicId: string | null; topicName: string | null;
  startedAt: string; finishedAt: string | null; status: 'running' | 'success' | 'failed';
  discoveredCount: number; shortlistedCount: number; emailedCount: number; publishedAfter: string | null;
  ranker: 'local' | 'claude' | null; rankerNote: string | null; htmlPath: string | null; error: string | null;
};
type RunVideoDetail = Video & {
  runId: string; topicId: string | null; queryText: string; ruleScore: number; llmScore: number; finalScore: number;
  reason: string | null; summary: string | null; tags: string[]; includedInEmail: boolean; rankPosition: number | null;
};
type Rating = { id: string; topicId: string | null; videoId: string; rating: number; feedback: string | null; userId: string | null; ratedAt: string };
type QueueItem = { id: string; userId: string; videoId: string; title: string; channelTitle: string | null; thumbnailUrl: string | null; position: number; addedAt: string };
type Stats = { totalVideos: number; totalTopics: number; totalRatings: number; runsToday: number; videosDiscoveredToday: number; avgRating: number };
type BlockEntry = { type: 'video' | 'channel'; id: string; title: string | null; createdAt: string };
type Invite = {
  email: string; name: string | null; method: 'google' | 'password'; status: 'active' | 'revoked';
  invitedAt: string; lastSeenAt: string | null; revokedAt: string | null;
};
```

## Routes (all under `/v1`, all need a token)

### Me
- `GET /me` → `{ sub: string; email: string | null; isAdmin: boolean }` (`isAdmin` = the caller manages users;
  the owner's other sign-ins listed in `OWNER_SUB` come back as the owner's `sub`)

### Users (admin only: **403** for everyone else)
- `GET /admin/invites` → `{ data: Invite[]; passwordInvites: boolean }` (`passwordInvites` = the Auth0 Management API
  client is configured)
- `POST /admin/invites` `{ email: string; name?: string | null; method: 'google' | 'password' }` → **201**
  `{ invite: Invite; setPasswordUrl: string | null }` | 400 bad email | **409** already invited | **503** password
  invite without the Management API client | 502 Auth0 refused. `password` creates the user in `youtube-digest-users`
  and returns a one-time set-password link (7 days). Inviting a revoked email restores it (and unblocks it in Auth0).
- `POST /admin/invites/:email/password-link` → `{ setPasswordUrl: string }` | 404 | 400 (Google invite) | 503 | 502
- `DELETE /admin/invites/:email` → `{ invite: Invite; auth0Blocked: boolean }` | 404. The API refuses the user at
  once; their Auth0 users are blocked. Their feed is kept.
- `GET /admin/access-requests` → `{ data: { email: string; attempts: number; firstAt: string; lastAt: string }[] }`:
  people refused at Google sign-in because they are not invited, most recent first (recorded by `/v1/access/check`)
- `DELETE /admin/access-requests/:email` → `{ success: true }` | 404. Hides the request until that person tries
  again. Inviting the email removes it.

### Access check (public, for the Auth0 post-login Action)
- `POST /v1/access/check` `{ email: string }` with header `x-access-check-secret: <ACCESS_CHECK_SECRET>` →
  `{ allowed: boolean }` | 401 wrong secret | 404 when `ACCESS_CHECK_SECRET` is not set. A `false` answer is
  recorded as a sign-in request for the admin (`GET /admin/access-requests`).

### Topics
- `GET /topics` → `{ data: TopicWithStats[]; count: number }`
- `GET /topics/:id` → `Topic` | 404
- `POST /topics` `{ name: string; maxAgeDays?: number | null }` → **201** `Topic`.
  `maxAgeDays` (1-3650): searches only ever look at videos published within that many days (e.g. 365 = last year).
- `PATCH /topics/:id` `{ name?: string; isActive?: boolean; maxAgeDays?: number | null }` → `Topic` | 400 (empty body) | 404
- `DELETE /topics/:id` → `{ success: true; deletedId: string }` | 404
- `POST /topics/:id/search` → **202** `{ started: true; topicId: string; runId: string }` | 404. The run continues in the
  background; poll `GET /runs/:runId` until `status !== 'running'`.
- `POST /topics/:id/queries` `{ queryText: string; priority?: number (1-10, default 1) }` → **201** `TopicQuery` | 404
- `PUT /queries/:id` `{ queryText: string; priority: number }` → `TopicQuery` | 404
- `PATCH /queries/:id/toggle` `{ isActive: boolean }` → `TopicQuery` | 404
- `DELETE /queries/:id` → `{ success: true }` | 404

### Videos and ratings
- `GET /videos?page&pageSize&date&englishOnly&isShort&topicId&source&category&publishedWithinDays`
  → `{ videos: VideoWithRating[]; total: number; page: number; pageSize: number }`.
  `page` default 1, `pageSize` default 50 (max 200), `date` = `YYYY-MM-DD` first-seen day, `englishOnly` default `true`,
  `isShort` `true|false`, `source` `topic|subscription`, `publishedWithinDays` 1-3650. Newest published first.
  Blocked videos and channels, and the caller's own hides ("Not this channel", "Already seen"), are always left out.
  Each video carries the caller's `verdict` (`up` | `down` | null) and `reasons` (chip ids).
- `GET /videos/categories` → `string[]` (categories of the caller's videos)
- `PATCH /videos/:videoId/category` `{ parentCategory: string; subCategory?: string | null }` → `{ success: true }` | 404
- `PATCH /videos/:videoId/short` `{ isShort: boolean }` → `{ success: true }` | 404
- `DELETE /videos/:videoId` → `{ success: true; deletedVideoId: string }` | 404. Takes the video out of the caller's feed with
  their ratings, verdicts and queue entry; other users who found it keep it.
- `POST /ratings` `{ videoId: string; rating: 1-5; topicId?: string | null; feedback?: string }` → **201** `Rating` | 404.
  **Deprecated** (older app builds): 4-5 also records a thumbs-up and 1-2 a thumbs-down.
- `GET /videos/:videoId/ratings` → `{ ratings: Rating[]; averageRating: number; total: number }` (the caller's own)

### Feedback (thumbs + reason chips; design in `docs/search-feedback-design.md`)
- `GET /feedback/reasons` → `{ reasons: { id; label; verdict: 'up'|'down'; group; scope: 'topic'|'global'|'hard' }[] }`
- `POST /feedback` `{ videoId; verdict: 'up'|'down'; reasons?: string[]; note?: string | null; topicId?: string | null;
  surface?: 'web'|'mobile'|'player'|'email'; watchedSeconds?: number | null; channelScope?: 'topic'|'global' }`
  → **201** `{ feedback: Feedback; hidden: boolean }` | 404. One verdict per user per video (a new one replaces it).
  Chips that don't match the verdict are dropped. Without `topicId`, the topic whose run found the video is used.
  `not_channel`, `already_seen` and `no_match` ("Doesn't match criteria") hide at once (`hidden: true`); the other chips
  adjust the caller's taste weights. `no_match` also runs the topic tune immediately instead of after `TUNE_DEBOUNCE_MS`.
- `DELETE /feedback/:videoId` → `{ success: true }` | 404 — takes the verdict back and un-hides.
- `GET /digest/latest` follows the caller's hides and taste order.

### Tuning (per caller, per topic)
- `GET /topics/:id/tuning` → `{ topicId; profile: { wants: string[]; avoids: string[]; version; updatedAt } | null;
  betterPicks: (Video & { score; summary; reason; query; becauseOf: { videoId; title } | null; foundAt })[];
  refine: { refinesToday; cap; allowed; reason }; suggestions: QuerySuggestion[]; canDecide: boolean;
  tunePrompt: boolean; dislikesSinceReview: number }` | 404. `QuerySuggestion` = `{ id; topicId; userId; action:
  'add'|'replace'|'deactivate'|'add_exclusion'; queryId; before; after; rationale; evidenceVideoIds; status; createdAt }`.
  The profile is written by Claude from the caller's recent verdicts on the topic, ~2 minutes after the last verdict
  (`TUNE_DEBOUNCE_MS`; verdicts in that window merge into one tune). The owner's profile goes into the ranker prompt of
  the shared topic runs.
- `POST /topics/:id/tuning/run` → the updated panel | 404 — tune now, no wait.
- `POST /topics/:id/better-picks/:videoId/dismiss` → `{ success: true }` | 404.
- `POST /topics/:id/tuning/reviewed` → the panel — resets the caller's "Tune this topic?" count.
- `POST /suggestions/:id/accept|reject` → `{ suggestion; topic }` | 403 (not the owner: `OWNER_SUB`; empty = anyone,
  for local dev) | 404 | 409 (already decided, or the query is gone). Accept applies it: add a query, replace its text,
  turn it off, or append ` -word`. A rejected idea isn't proposed again for 30 days; pending duplicates are skipped.
- `POST /feedback` also returns `tunePrompt: true` on a dislike once the caller has `TUNE_PROMPT_AFTER` (3) dislikes in
  the topic since their last review.
- Refine: when the newest verdict in a tune is a dislike, the tuner's refined query runs once (1 page, ~101 units),
  hides/judged/already-offered videos are dropped, the rest are ranked local-first with the taste, and the best
  `BETTER_PICKS_PER_REFINE` (5) with relevance >= 5 become Better picks. Guard: at most `REFINE_DAILY_CAP` (30) refines
  per Pacific day, and never into the daily runs' need (active queries x 200 + 1000) of `YOUTUBE_DAILY_QUOTA` (10000).
  Units are counted per Pacific day in `quota_ledger` by the API-key search client.

### Push (FCM HTTP v1; off until `FCM_SERVICE_ACCOUNT_JSON` is set)
- `GET /push/status` → `{ enabled: boolean }`
- `POST /devices` `{ token: string (20-4096); platform: 'android'|'ios'|'web' }` → **201** — the phone's FCM token for
  the caller (a token moves to whoever registered it last). `DELETE /devices/:token` → `{ success: true }` | 404.
- When a tune adds new query suggestions to a topic, the owner's phones get "<topic>: N suggested change(s)" with data
  `{ kind: 'suggestions', topicId }`; tapping opens the topic's videos with the AI card. Tokens FCM reports as
  unregistered are deleted.

### Weekly summary (no route)
- Worker job `{ "type": "weekly" }` — EventBridge Scheduler `kavix-learning-weekly-summary-prod`, Sunday 08:00
  America/Chicago; locally set `WEEKLY_CRON` (in `DIGEST_TZ`). Sends, through the digest notifiers (email to
  `EMAIL_TO`, Telegram), one summary of the last 7 days per topic: likes, dislikes and top reasons, the owner's taste
  profile, Better picks found, and pending query changes with a link to review them. Nothing is sent in a quiet week.

### Runs and stats
- `GET /runs?page&pageSize&topicId&status` → `{ data: Run[]; count: number; page: number; pageSize: number }`
- `GET /runs/:id` → `Run` | 404
- `GET /runs/:id/videos` → `{ videos: RunVideoDetail[]; total: number }` | 404
- `GET /stats` → `Stats`

### Queue (per signed-in user; shared by web and mobile)
- `GET /queue` → `QueueItem[]` (play order)
- `POST /queue` `{ videoId: string }` → **201** `QueueItem` (no duplicates; returns the existing item) | 404
- `PUT /queue/order` `{ videoIds: string[] }` → `QueueItem[]`
- `DELETE /queue/:videoId` → `{ success: true }` | 404
- `DELETE /queue` → `{ removed: number }`
- `POST /queue/playlist` `{ title?: string }` (body optional) → **201** `{ playlistId: string; url: string; added: number }` (private playlist, queue order; `added` can be lower than the queue size if YouTube rejects a video) | **400** `{ error }` if the queue is empty | 409 if YouTube
  is not connected (see Subscriptions)

### Curation (blocks, per user)
- `GET /blocks` → `BlockEntry[]`
- `POST /blocks` `{ type: 'video' | 'channel'; id: string; title?: string | null }` → **201** `{ success: true }`
- `DELETE /blocks/:type/:id` → `{ success: true }` | 404

### Subscriptions source (YouTube account, Google OAuth)
- `GET /subscriptions/status` → `{ connected: boolean; channelCount: number | null; lastRun: Run | null }`
- `POST /subscriptions/connect` → `{ authUrl: string }` (open in a browser; Google redirects to the public
  `GET /oauth/google/callback`, which stores the refresh token and shows a "connected" page)
- `POST /subscriptions/run` → **202** `{ runId: string }` | 409 if not connected. Fetches yesterday's uploads from all
  subscribed channels, ranks them (local AI first, Claude fallback), stores them with `source: 'subscription'`.
- `POST /channels/:channelId/unsubscribe` → `{ success: true }` | 409 if not connected | 404 if the user is not subscribed to that channel
- `GET /oauth/google/callback?code&state` (public) → HTML page; 400 for a bad/expired `state` or missing refresh token, 502 if Google rejects the code.
  See `docs/subscriptions.md`.

### Digest
- `GET /digest/latest?source` → `{ generatedAt: string | null; sections: { category: string; videos: RunVideoDetail[] }[] }`
  (videos marked `includedInEmail` in the latest successful run(s) of each topic, or of the subscription source, grouped by `parentCategory`)
