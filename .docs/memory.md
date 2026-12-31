# Memory: kavix-learning (formerly youtube-daily-digest)

Durable facts and decisions. Dates are absolute; times are US Central.

## Decisions (with reasons)

- **2026-12-30: one feed per user (owner's call).** Before this change, everyone who could sign in saw the owner's
  feed. Now topics, runs, runVideos, blocks, preferences, overrides and the YouTube token (`youtube:<sub>`) are owned
  (`ownerId`/`userId`). The `videos` catalog stays shared, and a user's feed is the videos their runs found. Only the
  admin's digests go to Telegram/email (`deliversExternally`). Design and rollout: `docs/user-invites.md`.
- **2026-12-30: invites live in the app, not in Auth0 secrets.** The Auth0 Action admits a Google user if
  `ALLOWED_EMAILS` lists them (the owner's two Gmails) or `POST /v1/access/check` says they are invited. Every "no"
  is recorded in `access_requests` and shown under Manage > Users > Tried to sign in. The API also refuses revoked
  invites on every request, so a revoke takes effect at once.
- **`OWNER_SUB` is a comma list:** `google-oauth2|113462336056896342775` (dsylvesteriii, the admin) and
  `google-oauth2|108365929251875935113` (dsylvesterviii, the phone, mapped to the admin's feed).
- **2026-12-26: mobile toolchain upgrade** (owner's request): AGP 9.5.3, Kotlin 2.5.0, Gradle 9.9.4, `compileSdk`/`targetSdk` 37 (the API level one below the newest, 38; owner's "next to latest"), all pub packages at latest majors (Riverpod 3, go_router 18, cached_network_image 4). App moved to AGP **built-in Kotlin** (`android.builtInKotlin=true`, no `kotlin-android` plugin in `app/build.gradle.kts`); Kotlin 2.5.0 stays pinned by the `apply false` line in `settings.gradle.kts`. Flutter SDK (3.47.2) not upgraded (machine-wide).
  - Traps: Kotlin 2.5 makes `kotlinOptions { jvmTarget }` a compile error; use `kotlin { compilerOptions { jvmTarget } }`. Riverpod 3: `valueOrNull` is gone (`.value` now returns null on error/loading), `StateProvider` needs `package:flutter_riverpod/legacy.dart`, failing providers auto-retry. `build_runner` is blocked by Windows Application Control (`gen_snapshot.exe`) on this PC; the app has no generated code, so it is not needed.
  - Trap: a Play-installed build has a different signature from a local debug build; `flutter run` uninstalls it (and its data) to install.
- **2026-12-22: full rename to "Kavix Learning"** (owner's request). Domain `kavixlearning.dsylvester.ai`, AWS prefix `kavix-learning` (new stack `kavix-learning-app-prod`; CDK prefix change = new stack, so the old one was scaled to 0 rather than mutated), Android/iOS id `ai.dsylvester.kavixlearning` (owner asked for `kavix-learning`; hyphens are invalid in package ids), Dart package `kavix_learning`, Auth0 scheme `kavixlearning`, GitHub repo `kavix-learning`.
  - Deliberately **not** renamed: Auth0 API identifier `https://api.youtube-digest.local` and connection `youtube-digest-users` (Auth0 identifiers are immutable), Atlas DB `youtube_digest` (rename = data copy), local Docker volume (would lose local data), Google Cloud project id `yt-sub-digest` (immutable).
  - Trap: two running stacks both fire the 05:00 digest cron, so the old service must stay at 0 tasks until it is deleted.

- **2026-12-20: merge `../yt-sub-digest` into this repo.** One API, one database, one web app, one mobile app. Subscription
  features (YouTube OAuth, subscriptions run, playlist, unsubscribe, Telegram) now live here; plan in
  `docs/merge-yt-sub-digest-plan.md`.
- **2026-12-20: ranking = local AI server first, Claude only when the local server can't be reached** (user's rule).
  The local server is an OpenAI-compatible llama.cpp `llama-server` at `http://192.168.128.230:11434`, **not Ollama**
  (`/v1/models`, `/v1/chat/completions` with `json_schema`). A reachable server that answers badly is retried once and
  does **not** trigger the fallback; only network error, timeout, 404 or 5xx does. Claude model `claude-opus-5-5` with
  server-side refusal fallbacks.
- **2026-12-20: SQLite/Drizzle replaced by MongoDB** (driver `mongodb@^7`, tests `mongodb-memory-server@^11`; never
  downgrade). Local Mongo runs in Docker on `127.0.0.1:27027` (not 27017, which another project uses).
- **2026-12-21: Auth0 on tenant `auth-mgmt-it`** (account dsylvesterviii@gmail.com, with "viii"). SPA + Native, both
  PKCE with no secret; API audience `https://api.youtube-digest.local`; email/password (sign-up disabled) + Google;
  post-login Action `youtube-digest-allowlist` admits only the owner's emails and the two `@example.test` test users.
  Inventory (client ids, grants, connection ids) is in the Auth0 vault `tenant-auth-mgmt-it.md`.
- **2026-12-21: topic `maxAgeDays`.** A search's `publishedAfter` = max(last success, now − maxAgeDays), and results are
  post-filtered by age too. The "Aluminum extrusions projects" e2e proves nothing older than 365 days comes back.
- **2026-12-21: AWS deploy** (user's choices): name prefix `youtube-digest` (names `youtube-digest-<name>-prod`; changing it
  replaces resources), account 318205107378 via profile `dsylvesteriii` (signed in as the account root, user accepted),
  MongoDB = the BJJ Open Mat Atlas cluster with a separate database `youtube_digest`, public URL
  `https://digest.dsylvester.ai`. ECS Fargate (not Lambda) because runs are async (202 then background work) and the
  daily digest cron runs in-process; Lambda would freeze both.
- **2026-12-21: UI size budgets raised** (initial 900 kB warn / 1.5 MB error; component style 4 kB / 8 kB). Trimming
  Bootstrap to the used modules saved only ~45 kB and needs deprecated Sass `@import`, so it was reverted.

## Constraints and traps

- **Never add keys to `APP_SECRET_KEYS` in `infra/aws/lib/app-stack.ts`.** Changing the secret's
  `GenerateSecretString` template makes CloudFormation generate a new secret value, wiping every key. A `cdk diff`
  caught this on 2026-12-30. Add keys by hand: read the secret, merge, then `put-secret-value`.
- **Always deploy with `-c alarmEmail=<owner email>`.** Without it the diff destroys the alerts SNS subscription.
- **Auth0 Action secrets cannot be read back,** and a PATCH replaces the whole secret list. `ALLOWED_EMAILS` was
  re-set explicitly on 2026-12-30 (Action version 2), working from the sign-in logs.
- **Migration order for data-shape changes:** run `migrate:owners --apply`, deploy, then run it again. It is
  idempotent and only touches documents without an owner.

- **Auth0 login window left open on Android (fixed 2026-12-29):** `MainActivity` must not have `android:taskAffinity=""` (Flutter template default). Auth0's `AuthenticationActivity` is `singleTask` with the package affinity, so the empty affinity put the sign-in Custom Tab in a second recents task; a leftover "Authorize App" tab stayed, and reopening that card started a second sign-in. Also set on Auth0 app `kavix-learning-mobile`: `skip_non_verifiable_callback_uri_confirmation_prompt: true` (custom-scheme callbacks otherwise show the "Authorize App" consent page). Recorded in the Auth0 vault `tenant-auth-mgmt-it.md`.
- **Play (2026-12-30):** Kavix Learning 1.0.1 (2) went public 2026-12-28 (store page 200); the transfer to the personal account "Davis Sylvester III" (5565538288124404703) completed 2026-12-30, with YouTube Daily Digest (`ai.dsylvester.digest`, internal testing). Future releases ship from the personal account.
- **Android e2e traps (2026-12-26):** after a restart the rated card can sit at the bottom with its feedback capsule under the tab bar, so judge the rating only once the capsule is on screen; the notification-permission prompt can open *after* the video list appears, so sign-in waits ~6 s for it. Both handled in `e2e/android/flows.mts`.
- **AWS cannot reach the local AI server.** In the cloud every run falls back to Claude after a 3 s availability check,
  so `ANTHROPIC_API_KEY` must be set in the secret or ranking fails.
- **The cloud secret `youtube-digest-app-prod` holds a generated `RATING_LINK_SECRET`.** Read the secret and merge before
  any `put-secret-value`, or signed rating links in sent digests stop verifying.
- **(Superseded 2026-12-23, Lambda.)** ~~A fresh stack must be deployed with `-c desiredCount=0` first.~~ On Lambda there
  is no desiredCount: a new stack deploys with an empty secret (`/ready` 503) and works once the secret is filled and
  the functions cold-start again (redeploy or change a function setting).
- **On Lambda only `/tmp` is writable.** `REPORTS_DIR=/tmp/reports`, `HOME=/tmp`. The digest HTML copy is best-effort
  and does not survive the invocation.
- **CDK deploys build the image locally: Docker Desktop must be running.**
- **Atlas access list must allow `0.0.0.0/0`.** Lambda (outside a VPC) has changing public IPs, as Fargate did.
- **Auth0 CLI under the PowerShell tool writes its login to `<cwd>/.config/auth0/config.json`** (HOME is unset there), so
  a login made in PowerShell is invisible to Git Bash and vice versa. That folder is in the repo dir and holds tokens;
  it is git-ignored. Prefer the Git Bash `auth0` (reads `~/.config/auth0`).
- **Auth0 dashboard moved Callback/Logout/Web Origin fields to a separate "URLs" tab** (`/applications/<id>/urls`).
- **New Auth0 apps are auto-enabled on every connection in `auth-mgmt-it`.** Switch them off where not wanted.
- **mongodb-memory-server can't spawn its downloaded `mongod` (Windows Smart App Control).** Tests use
  `MONGOMS_SYSTEM_BINARY` from the git-ignored `.env.test.local`. KB entry: `testing/mongodb-memory-server-smart-app-control.md`.
- **Root `bun test` must not pick up the UI's tests** — `bunfig.toml` sets `[test] root = "./src"`.
- **The yt-sub-digest YouTube refresh token had expired** (`invalid_grant`); it was not imported. The owner must click
  "Connect YouTube" once.
- **Don't reuse other projects' credentials** unless the user says so. The BJJ Atlas URI was copied only because the user
  asked for that cluster.

- **Alarm email is never committed.** `infra/aws/bin/infra.ts` reads `-c alarmEmail=...` or `ALARM_EMAIL`; a deploy
  without it removes the email subscription from the alerts topic. Always deploy with `-c alarmEmail=<owner email>`.
- **`digest-missed` alarm reads the worker log group and treats missing data as BREACHING** (since 2026-12-23): the
  worker only logs when it runs, so hours with no line count as "not finished". It fires when none of the last 24
  hourly periods had a "Daily digest finished" line.
- **`error-logs` alarm fires on any `level: error` line** (threshold 1 / 5 min). Expect noise if a run fails; that's intended.
- **`.claude/settings.json` is untracked on `main`** (PR #19). Keep it out of every commit; it's in `.gitignore`.

- **`ui/package.json` has npm `overrides`** (tar ^8, glob ^14, minimatch ^11, css-what ^8, semver@7 ^7.8.6, beasties ^0.5.7 since 2026-12-24 for domutils >= 4.1), added
  2026-12-22 to clear Dependabot alerts in Angular 21 CLI/build tooling without a major Angular upgrade. They force
  majors the CLI did not ask for; `ng build`, `ng version` and tests pass. Remove them when moving to Angular 22.
- **Google OAuth "Publish app" is greyed out until Branding has a home page and privacy policy URL.** Project
  `yt-sub-digest` (number 5385136167).

- **dsylvester.ai DNS lives in Route 53, registrar is Hostinger.** Until 2026-12-23 05:24 CST the `.ai` registry
  delegated to 2 Route 53 + 2 dead Cloudflare NS, so Cloudflare/1.1.1.1 returned SERVFAIL and Play said "DNS could not
  be resolved for your data deletion page". Fixed with the Hostinger API (`PUT /api/domains/v1/portfolio/dsylvester.ai/nameservers`,
  token = Windows Machine env var `DAVIS_HOSTINGER_API_KEY`; the `DAVACO_*` token is for Davaco domains only). Hostinger's
  read-back still lists only ns1/ns2; check the registry (`nslookup -type=ns dsylvester.ai v2n0.nic.ai`) instead.
- **Play re-checks the data-deletion URL only when Data safety is saved again**; Save stays disabled without a change.
- **Angular needs `withInMemoryScrolling({anchorScrolling})` plus a component `scrollToAnchor`** for `/privacy#account-deletion`
  to land on the section on a cold load.
- **Play Sign-in details only saved when the owner pasted the password, clicked Add, and the agent clicked Save.**
  Reviewer account `play-reviewer@kavixlearning.dsylvester.ai` (Auth0 `auth0|6b2c47e8054ee73a131d4941`, in
  `youtube-digest-users`); password only in git-ignored `.env.e2e.local`. MFA not verified (CLI token lacks the scope).
- **Play decisions (owner, 2026-12-23):** Production track, public listing but invite-only sign-in, contact
  dsylvesteriii@gmail.com, target audience 18+, IARC teen-level, store icon + feature graphic labelled AI-made.

## Verified state (2026-12-21)

- Backend: eslint clean, `tsc` clean, `NODE_ENV=test bun test` 51 pass.
- UI: `ng build` with no warnings, `bun test` 32 pass. Mobile: `flutter analyze` clean, `flutter test` 35 pass.
- Local e2e (Playwright CLI): `pages-smoke` and `aluminum-extrusions` pass (48 videos, all within 365 days, ranked by the
  local AI server).
- Mobile: signed in on the Android emulator and on a USB Samsung SM-S166V; release APK pointed at the cloud installed on
  the Samsung.
- AWS: stack deployed; `https://digest.dsylvester.ai/health` and `/ready` return 200 (`db: ok`); `/v1` returns 401
  without a token; `pages-smoke` passes against the cloud (`E2E_BASE_URL`).
- Cloud ranked search verified 2026-12-21: aluminum e2e passed, ranked by Claude (key from `.env` `ANTHROPIC_API_KEY_DAVIS`).
- **Not verified in the cloud:** Google OAuth connect (redirect URI not added yet), the 05:00 daily digest cron.

- **Two search windows (2026-12-23).** The daily job searches since the last successful run (capped at maxAgeDays) so digests do not repeat; a search the user starts (`POST /v1/topics/:id/search`) always covers the full maxAgeDays window. Before this split, a repeat manual search only looked back to the previous run and found 0.

- **2026-12-23: moved from ECS Fargate to Lambda** (owner's decision, after a ~$40/month cost estimate; the old
  "ECS because runs are async and the cron is in-process" reason was solved, not ignored).
  - One image, two functions: `kavix-learning-api-prod` (function URL behind CloudFront) and
    `kavix-learning-worker-prod` (async invokes + EventBridge Scheduler 05:00 America/Chicago). Lambda Web Adapter
    0.9.1 runs the Elysia app unchanged; worker jobs arrive at `POST /events` (only when `WORKER_MODE=true`).
  - User-started runs go through `IJobDispatcher` (Lambda invoke in AWS, in-process locally). Worker `retryAttempts: 0`
    so a failure never sends a second digest.
  - Function URL auth is `NONE` plus the `X-Origin-Verify` check in the app, not CloudFront OAC: OAC would need an
    `x-amz-content-sha256` body hash on every POST from the SPA/mobile app.
  - Trap: the first image (unbundled, with `googleapis`) took 38 s to cold-start and blew Lambda's 10 s init limit.
    Bundling with `bun build` and `@googleapis/youtube` brought it to ~3 s. Keep the bundle; don't add heavy deps.
  - Way back to containers: docs/aws-upgrade-path-internal-alb.md (internal ALB + CloudFront VPC origin, ~$33/month).

## AI-assisted search feedback (2026-12-24/25)

- Design and owner decisions: `docs/search-feedback-design.md` (interview of 2026-12-24, follow-ups 2026-12-25).
- Shared runs stay one YouTube search per topic; they follow the owner's taste (`OWNER_SUB`). Per-user taste only
  re-sorts and hides in `/v1/videos` and `/v1/digest/latest`. Without `OWNER_SUB` no taste reaches the runs or email links.
- Claude writes taste profiles, refined queries and suggestions (owner's choice); scoring stays local-first. The
  tuner shares the Anthropic client and `CLAUDE_MODEL`; `RANKER_FALLBACK=none` turns tuning off.
- Quota guard counts only the API-key search client (`quota_ledger`, Pacific day). The subscription run uses the OAuth
  client's project and is not counted.
- Push needs no google-services.json: Firebase starts from dart-defines (`PushConfig`), so builds work without Firebase.
- Trap: `firebase_messaging` 17 deprecates `getToken`/`onTokenRefresh` for `register()`/`onRegistered`, but `register()`
  needs an opt-in (manifest/plist) and returns an installation ID, not the token FCM HTTP v1 `message.token` takes. We
  keep the token API (with `// ignore: deprecated_member_use`). Sign-out unregisters the phone before Auth0 logout.
- FCM: delete a device only on an explicit `UNREGISTERED` errorCode; a bare 404/INVALID_ARGUMENT can be a config error.


## 2026-12-25 additions

- `no_match` ("Doesn't match criteria") is the strongest dislike: hard-hides the video (`seen`), channel -0.25 in the topic, and schedules the tune with no debounce (`TuningService.schedule(..., urgent)`). The tuner prompt tells Claude to name the mismatch in avoids and prefer add_exclusion/replace.
- The mobile player shows `m:ss / m:ss` (`player-position`); `playing` in PlayerUiState includes buffering, so only the clock proves playback.
- Android minSdk is 36 by the owner's choice (2026-12-25); Play will only offer the app to Android 16+.
- Cloud emails are off: CDK sets `EMAIL_FROM`/`EMAIL_TO` to ''. The weekly summary and digest emails need both (and a Resend-verified sender).
- Emulators on this PC are shared with other sessions (5554 Pixel_9_API_36, 5580 CT_Messages_Test). Use an own AVD/port for long runs; see docs/android-e2e.md.
- Play release order (owner's choice 2026-12-25): 1.0.1 (2) stays in Production review untouched; 1.0.2 (3) (push, glass, minSdk 36) is uploaded only after it clears. Changing a release that is in review restarts the review.
- The Play "urgent issue with your payments account" notice is the Davaco, LP payments profile asking for tax-verification documents (Payments profile → Update tax info). Owner-only; it does not affect publishing a free app.
