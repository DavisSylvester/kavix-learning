# YouTube subscriptions source

Fetches new uploads from the channels you subscribe to, ranks them (local AI server first, Claude only when the local
one is unreachable), groups them by category, stores them with `source: 'subscription'` and sends the digest by email
and Telegram. Ported from `yt-sub-digest`.

## Setup

1. Google Cloud OAuth client (Web application) with redirect URI `http://localhost:3101/oauth/google/callback`.
   Put `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` in the git-ignored `.env`.
2. Optional Telegram: `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` (messages are plain text, split at 4000 characters).
3. Start the API (`bun run api`) and connect the account (once):
   - `POST /v1/subscriptions/connect` (with your Auth0 bearer token) returns `{ authUrl }`.
   - Open `authUrl`, approve. Google redirects to `/oauth/google/callback`, which checks the signed, 10-minute `state`,
     stores the refresh token in the `oauthTokens` collection (`_id: 'youtube'`) and shows "YouTube connected".
   - The scope is `https://www.googleapis.com/auth/youtube` (read subscriptions, unsubscribe, manage playlists), with
     `access_type=offline` and `prompt=consent` so Google returns a refresh token.
   - `GET /v1/subscriptions/status` shows `connected`, the channel count and the last run.

If Google answers `invalid_grant` later, the refresh token expired or was revoked (OAuth apps in "Testing" mode expire
tokens after 7 days; publish the app or reconnect). Connect again.

## Running

- On demand: `POST /v1/subscriptions/run` (202 `{ runId }`, 409 when not connected); poll `GET /v1/runs/:id`.
- CLI: `bun run run-subscriptions` (or `bun src/jobs/run-subscriptions.mts`).
- What a run does: lists subscriptions, takes uploads published since the last successful subscription run (first run:
  24 hours; never more than 7 days back), drops blocked videos and channels, applies Shorts overrides (Shorts are stored
  but not ranked or emailed), ranks the rest in batches of 20 with your category hints, marks the top 5 per category
  `includedInEmail`, renders the digest grouped by category and sends it.
- Latest result: `GET /v1/digest/latest?source=subscription`.

## Learning from you

- `PATCH /v1/videos/:id/category` and `/short` also write an `overrides` document. A video you recategorized keeps your
  category when it is seen again; two corrections of one channel to the same category become a hint for the ranker;
  three Shorts from one channel make that channel's uploads Shorts.
- Ratings nudge the `channel` / `category` preferences, which weight the ranking (40% preferences, 60% model score).
- `POST /v1/blocks` blocks a video or channel; blocked items never appear in lists, runs or the digest.

## Other account features

- `POST /v1/channels/:channelId/unsubscribe` deletes the YouTube subscription (404 if not subscribed).
- `POST /v1/queue/playlist` turns the caller's queue into a private playlist.

## Schedule

Set `DIGEST_CRON` (for example `0 5 * * *`) and `DIGEST_TZ` (default `America/Chicago`) in `.env`. The API process then
runs every active topic, followed by the subscription run if YouTube is connected. Leave `DIGEST_CRON` empty to turn it
off, or run `bun run run-all` / `bun run run-subscriptions` from an external scheduler instead.

## Importing from yt-sub-digest

`bun run import:yt-sub-digest [userId=legacy] [path]` upserts ratings, channel/category scores, the watch queue (for
`userId`), blocks and overrides from `../yt-sub-digest/data`, copies the Google client and Telegram settings into `.env`,
and stores the refresh token if it is still valid. It is idempotent and prints source versus MongoDB counts. Legacy
ratings (1-4) are kept as they are; scores map to preferences with `(avg - 2.5) / 1.5`.
