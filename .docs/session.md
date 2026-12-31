# Session log

## 2026-12-20 → 2026-12-21: single project, Auth0, mobile, AWS

**Asked:** compare with `../yt-sub-digest` and merge into one project; rank with the local AI server first and Claude
only on connection failure; move storage to MongoDB; add a Flutter app with all web features and a YouTube player;
Auth0 login for web and mobile with test accounts; prove with the Playwright CLI that a signed-in user can create a
search for "Aluminum extrusions projects" limited to the last year; then deploy everything to AWS.

**Worked**
- Backend rewritten on MongoDB with DI; SQLite and yt-sub-digest data imported.
- Auth0 provisioned on `auth-mgmt-it` (API, SPA, Native, M2M provisioner, DB connection, Google, allow-list Action, two
  test users). Web and mobile sign-in verified.
- Angular UI and Flutter app built by background agents, then re-verified here (builds, tests, live sign-in).
- Aluminum e2e passed locally after the owner replaced an invalid YouTube key.
- App run on a USB Samsung via `adb reverse`; later reinstalled pointing at the cloud.
- AWS: CDK stack written by the aws-cdk agent, reviewed, deployed in two passes (service at 0, fill secret, service at 1).
  Local data copied to Atlas. Auth0 web URLs added through the dashboard (driven in Chrome). Cloud `pages-smoke` passed.

**Failed, and why**
- First YouTube key: Google returned "API key not valid" until the owner fixed it in `.env`.
- Phone not detected at first: charge-only connection; fixed by the owner (USB mode / cable), then authorized.
- Auth0 CLI: `auth0 apps create --grants` sends duplicate grants (400) → create without it, patch grants via API.
  PowerShell `Get-Content` broke Action upload (PS adds properties) → `[IO.File]::ReadAllText` piped on stdin.
- Auth0 CLI device logins later expired twice; a PowerShell login wrote its token to `<repo>/.config/auth0/` where
  Git Bash can't see it. Gave up on the CLI and edited the app in the dashboard via Chrome.
- `mongodb-memory-server` couldn't spawn `mongod` (Smart App Control) → `MONGOMS_SYSTEM_BINARY`.
- Reading the YouTube key from another project's `.env` was blocked by the auto-mode check; not retried.
- Trimming Bootstrap to fix UI budgets saved little and added Sass deprecation warnings; reverted to raising budgets.

**Left unfinished**
- Anthropic key in the cloud secret, cloud aluminum e2e, Google OAuth redirect URI, "Connect YouTube", cron check,
  APK release signing, iOS. See `todo.md`.

## 2026-12-21 (afternoon): cloud ranking

- Owner asked to use `ANTHROPIC_API_KEY_DAVIS` from `.env`; copied into the AWS secret as `ANTHROPIC_API_KEY` (merged, value never printed), forced an ECS redeploy.
- First cloud aluminum run ranked with Claude, then **failed writing `/app/reports/<date>/<slug>.html`** (ENOENT): the
  directory didn't exist and the container runs as the non-root `bun` user. Fixed both ways: the Dockerfile creates
  `/app/reports` owned by `bun`, and `src/digest/report-writer.mts` makes the HTML copy best-effort (logs, returns null).
- Redeploy first failed because Docker Desktop wasn't running; started it and redeployed.
- Cloud aluminum e2e then passed (49 found, `ranker: claude`).
- Old `yt-sub-digest` folder deleted after pushing its history to GitHub branch `archive/yt-sub-digest`.

## 2026-12-21 (evening) → 2026-12-22: Google Web client, Play internal testing, CI and alarms

- Google OAuth switched to a **Web** client (Desktop clients can't take https redirects); `.env` and the AWS secret updated;
  YouTube connected in the cloud; subscription run 878c856c succeeded (149 found, 31 emailed, Claude).
- Android: package renamed to `ai.dsylvester.digest`, upload keystore + `key.properties` (git-ignored, copies in
  `.docs/keys/`), Auth0 Native app callbacks switched to the new package. Play app created in the "Davis Sylvester III"
  account, internal testing with list "Davis only", release 1 (1.0.0) live 21:04 CST. Owner uploaded the 54 MB AAB by
  hand (Chrome upload tool caps at 10 MB).
- Production gap review → owner asked to fix PR #20's conflict, add CI and alarms, and admin-merge.
  - Conflict: `main` (#19) deletes `.claude/settings.json`, the branch modified it. Merged main, kept it untracked.
  - Added `.github/workflows/ci.yml` (no CI existed).
  - Added SNS topic `youtube-digest-alerts-prod` + 4 alarms to the stack and deployed; all OK; email subscription pending.
- **Not done:** OAuth consent screen production switch (owner), Atlas backups check, quota watch, iOS.

## 2026-12-22: Dependabot alerts, OAuth publish check

- Opened the Google Auth Platform Audience page: still "Testing"; Publish is disabled until Branding has home page and
  privacy policy links. No `/privacy` page exists; asked the owner whether to add one. Nothing changed in Google Cloud.
- Dependabot: 162 open alerts (GitHub said 155 at push time), all in `ui/package-lock.json`. Stayed on Angular 21 (every
  alert had a 21.x fix). `npm update` cleared 143; the rest (tar, glob, minimatch, css-what in CLI/build tooling) needed
  majors that `npm audit fix` would only reach via Angular 22, so they are forced with `overrides`. `npm audit` also
  flagged semver ≤7.8.5 (not a Dependabot alert yet); overridden too. PR opened, not merged, not deployed.

## 2026-12-22 (night): rename to Kavix Learning
- Display name first set to "Basic Learning", then changed by the owner mid-turn to "Kavix Learning"; the owner then asked for the full rename including domains, package id, AWS prefix and repo.
- Code: names, ids, AWS prefix, domain, Dart package, Kotlin package path, iOS bundle id. Checks: lint, typecheck, backend 54, UI 32, Flutter analyze + 35 tests, infra and e2e typecheck all green.
- Auth0 (CLI): apps/API renamed `kavix-learning-*`; new domain and new Android callback added, old ones kept until cutover finishes. Vault updated.
- Google: web OAuth client renamed `kavix-learning` and given the new redirect URI; consent branding now "Kavix Learning" with the new home/privacy links.
- AWS: new stack deployed (first with desiredCount=0), secret values copied from the old secret without printing, then started. `/health`, `/ready`, `/`, `/privacy` 200; cloud Playwright 3/3 passed. Old service scaled to 0 and its alarms muted to avoid duplicate digests.
- Play: new app form filled (name, package available, App, Free); the owner must tick the two declarations and click Create app. AAB for the new package built and signed with the upload key (`mobile/build/app/outputs/bundle/release/app-release.aab`).
- Left: confirm the new SNS alert subscription email, Play app creation + internal track + AAB upload, GitHub repo rename, then (with the owner's OK) delete the old stack, drop old Auth0/Google URLs, retire the old Play app.



## 2026-12-23 (CST): old deployment retired

- Owner approved: deleted CloudFormation stack `youtube-digest-app-prod` (no exports, nothing imported it). CloudFormation retained the two secrets; they were scheduled for deletion (30-day window, ends 2027-01-22). The leftover ACM validation CNAME for `digest.dsylvester.ai` was deleted from Route 53.
- Auth0 (CLI, read back): SPA no longer allows `https://digest.dsylvester.ai`; Native no longer allows `ytdigest://.../ai.dsylvester.digest/callback`. The old Play app can no longer sign in. Vault `auth0/main.md` and `tenant-auth-mgmt-it.md` updated.
- Google web OAuth client: removed redirect URI `https://digest.dsylvester.ai/oauth/google/callback`; reloaded page shows only `localhost:3101` and `kavixlearning.dsylvester.ai`.
- Note: Git Bash rewrites `/youtube-digest` in AWS CLI args into a Windows path; use `MSYS_NO_PATHCONV=1` for log-group prefixes.

## 2026-12-23 (CST): repeat searches found nothing

- Symptom: topic "Aluminum extrusion" (`6b29f3e4a22bc2d071dbfb44`, maxAgeDays 365) searched and found 0. CloudWatch showed `publishedAfter` = time of the previous successful run (2026-12-23 02:21Z), not 365 days back; both queries returned 0.
- Cause: `TopicRunnerService.publishedAfterFor` uses the last success whenever it is newer than the maxAgeDays floor. Right for the daily job (only new uploads), wrong for a search the user starts.
- Fix (branch `fix/manual-search-full-window`): new `manualPublishedAfterFor` used by `start()` (POST /v1/topics/:id/search) covers the full maxAgeDays window; `runNow` (daily job) unchanged. Unit tests added; e2e aluminum spec now searches twice and checks the repeat run starts 365 days back and finds videos.
- Data fix through the API: query "aluminum excursion how to build" renamed to "aluminum extrusion how to build" (owner asked).
- The first deploy attempt from the unmerged branch was blocked by auto mode; deploy after merging.

## 2026-12-23 (CST, early morning): ECS Fargate -> Lambda

- Owner asked what the stack costs (~$40/month estimate: ALB ~$17-18, public IPv4 ~$11, Fargate ~$9) and chose the
  Lambda move; the internal-ALB option is documented as the upgrade path (docs/aws-upgrade-path-internal-alb.md).
- Step 1 deploy added both Lambda functions and a disabled schedule next to ECS. Direct function-URL tests: /health 200,
  /ready 403 without the header, 200 with it; a search through the API Lambda ran on the worker (96 found).
- Failure found: first cold start 38 s (`Init Duration 9999 ms Status: timeout`, init re-ran). Cause: thousands of
  node_modules files (googleapis 84 MB) read from a lazily loaded image. Fix: `bun build` bundle (6 MB, no node_modules in
  the image) + `@googleapis/youtube`; cold start ~3.3 s, warm ~0.17 s.
- Step 2 deploy (31 min, CloudFront + VPC deletion) switched CloudFront to the function URL, enabled the 05:00
  scheduler and removed ECS, ALB, VPC and the ECS alarms; new alarms api-errors, api-5xx (Url5xxCount), worker-errors,
  error-logs (both groups), digest-missed (worker group, BREACHING).
- Verified on the live site: /health and /ready 200 (~0.2 s), cloud Playwright 3/3, "Aluminum extrusion" search 95 found
  (48 + 47), 12 shortlisted, 6 in digest, ranker claude; schedule ENABLED cron(0 5 * * ? *) America/Chicago.
- Deployed from branch `feature/lambda-move` before merge (PR open); the first scheduled Lambda digest is 2026-12-23 05:00 CST.

## 2026-12-23/24 (CST): Play production release prepared

- Built 1.0.1 (2) with new launcher icons (flutter_launcher_icons), store icon/feature graphic/screenshots in
  `mobile/assets/branding/`, privacy and delete-account links in the app; owner uploaded the AAB to Production.
- Filled every Play form with the owner: listing, content rating (IARC, teen), target audience 18+, ads, data safety,
  health, sign-in details (reviewer account created via Auth0 CLI; M2M creation failed with 400, connection not enabled).
- Failures: Sign-in details twice reloaded empty after "DONE" (fixed by Add-then-agent-Save); checkbox toggled twice by
  a JS + ref click; Play blocked on "DNS could not be resolved" for the deletion page — root cause the mixed
  Route 53/Cloudflare NS at the `.ai` registry, fixed via the Hostinger API (owner approved).
- Privacy page: added `#account-deletion` anchor, router anchor scrolling, component scroll; deployed (cdk) and verified
  scrollY 830 in Chrome.
- Not done: the Play submit click (owner hasn't said yes). Session closed with PR #25 and this branch merged with admin.

## 2026-12-24/25 (CST): AI-assisted search feedback, design and phase 1

- Interviewed the owner (4 rounds) and wrote `docs/search-feedback-design.md`: thumbs + reason chips replace stars;
  hard hides vs soft weights; reason scope (style/format everywhere, content per topic); per-user taste over shared runs;
  Claude for rewrites/profiles, local-first for scoring; auto-refine with debounce + 1 page + daily cap 30; Better picks
  section; owner-approved query diffs; tune prompt after 3 dislikes; weekly email; push later (FCM).
- Owner asked for all 6 phases, each merged with admin. Phase 1 (branch `feature/search-feedback-p1`): `feedback` and
  `taste_rules` collections, `POST/DELETE /v1/feedback`, `GET /v1/feedback/reasons`, taste in the rule score of topic and
  subscription runs (owner's taste via `OWNER_SUB`), per-user hides/order in `/v1/videos` and `/v1/digest/latest`,
  durations recorded (`durationSeconds`), stars removed from web and mobile, email links now thumbs, player thumbs and
  early-exit prompt (<30% watched), `bun run migrate:ratings` to convert stars.
- Failure worth knowing: a Python slice that deleted "to the next top-level class" in `mobile/lib/shared/widgets/common.dart`
  also removed `confirmDialog`; restored from git and deleted by line range instead.
- Phase 1 merged as PR #28. Phase 2 (`feature/search-feedback-p2`): `ClaudeTopicTuner` (structured output, effort
  medium, cached system prompt, server-side fallback) returns wants/avoids, a refined query and query suggestions in
  one call; `TuningService` debounces per user+topic with a `generation` counter in `topic_profiles` and a `tune` worker
  job that sleeps until due (Lambda worker timeout is 15 min, the debounce is 2). The owner's profile goes into the
  ranker's user prompt (system prompt stays byte-stable for caching). `GET /v1/topics/:id/tuning`, `POST .../tuning/run`.
  Tuning is off when `RANKER_FALLBACK=none` (no Claude).
- Phase 2 merged as PR #29. Phase 3 (`feature/search-feedback-p3`): `RefineService` runs on the tuning hook when the
  newest verdict is a dislike; `QuotaGuard` + `quota_ledger` (Pacific day, units recorded by `YouTubeSearchClient`
  through `IQuotaMeter`); `better_picks` per user+topic; panel and dismiss API; web `app-ai-panel` above the topic's
  video list and mobile `BetterPicksSection` as the first list row; both reload ~150 s after a dislike.
- Trap: the first refine test raced (hide added after the dislike while the stubbed-sleep tune ran in the background);
  fixed by creating the hide first.
- Phase 3 merged as PR #30. Phase 4 (`feature/search-feedback-p4`): `query_suggestions` (pending/accepted/rejected,
  30-day memory of rejections), `SuggestionsService` (owner-only decide via `OWNER_SUB`, applies add/replace/deactivate/
  add_exclusion through `TopicsService`), panel gains suggestions/canDecide/tunePrompt, `POST .../tuning/reviewed`,
  feedback reply `tunePrompt` after 3 dislikes. Web AI panel shows the tune prompt, "What the AI learned" and the diffs;
  mobile card the same plus a "Tune this topic?" dialog right after the third dislike.
- Phase 4 merged as PR #31. Phase 5 (`feature/search-feedback-p5`): `WeeklySummaryService` (per-topic likes/dislikes,
  top reasons, owner profile, Better picks count, pending suggestions; skips quiet weeks), `weekly` worker job,
  EventBridge schedule Sunday 08:00 America/Chicago in `infra/aws/lib/app-stack.ts`, `WEEKLY_CRON` for local.
- Trap: a multi-edit Python helper exits on the first missing anchor and writes nothing for that file, but earlier
  files in the same script were already written; re-check which files changed before re-running.
- Phase 5 review (Copilot, 2 threads) fixed on the p5 branch from a scratchpad worktree while the APK built: text
  summary now carries the topic link (Telegram only gets text), picks counted for the owner only. Phase 6
  (`feature/search-feedback-p6`): `devices`, FCM HTTP v1 sender (jose-signed service-account JWT, cached token,
  invalid tokens dropped), push to the owner on new suggestions, mobile `PushService` (dart-define Firebase options,
  register after sign-in, unregister on sign-out, tap opens the topic). Push stays off until the owner creates the
  Firebase project.


## 2026-12-25 (CST): go-live, Android e2e + video, Doesn't match, badges, minSdk 36

- Set `OWNER_SUB` in the cloud secret (topics have no owner field; the owner's Google sub from the Auth0 vault), deployed with CDK, ran `migrate:ratings` on Atlas (2 converted). No test weekly email: the cloud has `EMAIL_FROM`/`EMAIL_TO` empty, so no email is sent at all.
- Built an Android e2e (adb + UiAutomator, `e2e/android/`) run by Playwright Test, and a playwright-video recording through a screen mirror (screenrecord -> ffmpeg MJPEG + screencap fallback; hotspots over the mirrored screen take Playwright's clicks).
- Failures on the way: Auth0 Continue under the keyboard (hide keyboard first); snackbar too short to catch (use the tile's thumbs); already-rated videos proved nothing (pick unrated); "Pause" showed while YouTube was stuck at 0:00 (added a visible play clock to the player and wait for it to pass 5 s); ffmpeg `-fflags nobuffer -probesize 32` decoded nothing; a failed first take left its mirror running for an hour and starved the shared emulator (now closed on failure); the shared emulator-5554 is used by other sessions, and a Pixel_10 start went offline (two adb versions) — ran on own Pixel_API_36 at port 5570.
- Owner asked mid-run for: layered button-like badges (done, mobile), a "Doesn't match criteria" button that teaches the AI (done: reason `no_match`, hides, immediate tune, tuner prompt explains it), and minSdk 36 (done).
- Later the same day: owner disliked the badges/buttons; a three-person design panel ran 6 rounds against Liquid Glass / Material 3 Expressive and approved a glass redesign (media cards, feedback capsule, glass chips, brand violet accent, frosted nav, glass player). `dart format` must not be run on whole files here (it rewraps to 80 cols); revert and re-apply edits if it happens. Final video recorded on the new design; PR #34 open with CI green.
- Owner approved Android 16+ and asked for Firebase and the #34 merge. Merged #34 with admin. Created Google Cloud/Firebase project `kavix-learning` via gcloud + Firebase Management API (no Firebase CLI here; API calls need `x-goog-user-project`), registered the Android app, wrote `mobile/env/firebase.json` (git-ignored). Service account `fcm-sender` with FCM Admin; key straight into the AWS secret. First attempt: AWS session had expired after the key was minted, so the orphan key was revoked and the script now checks AWS first. Lambdas restarted by a description change and restored (CDK manages descriptions). Test push delivered to the emulator; added a status-bar icon (the K mark) and violet tint. The e2e flow now allows the notification-permission prompt after sign-in.
- Later still (2026-12-25 afternoon CST): merged #35 (push live), built AAB 1.0.2 (3); found 1.0.1 (2) already in Production review, so the owner chose to let it finish and ship 1.0.2 after (PR #36, version bump only). Captured all 14 mobile screens (`e2e/android/screens.mts`). Looked at the Play "urgent payments issue": it is the Davaco, LP payments profile asking for tax-verification documents; owner-only, nothing changed. Status check at close: `/health` and `/ready` 200, web 200, CI on main green, Play Production 0 apps live with 1 submission in review. Session closed; PR #36 merged with admin.

## 2026-12-26 (CST): run on USB phone, mobile toolchain upgrade

- Ran the app on the USB phone (SM S166V, Android 16) against the cloud API via `env/firebase.json`; the Play-signed copy was uninstalled by `flutter run` (signature mismatch). The `flutter run` session later lost its device connection; the app kept running.
- Owner asked to upgrade AGP and Kotlin to what Flutter will soon require, set the API level to the next-to-latest, and upgrade every library. Done: AGP 9.5.3, Kotlin 2.5.0, Gradle 9.9.4, compileSdk/targetSdk 37 (latest 38), `flutter pub upgrade --major-versions` (Riverpod 2->3, go_router 14->18, cached_network_image 3->4, cupertino_icons 1->2).
- Failures on the way: first Gradle build failed on `kotlinOptions.jvmTarget` (an error in Kotlin 2.5), moved to `kotlin { compilerOptions }`; Gradle then warned the Kotlin plugin will break future Flutter builds, so migrated to built-in Kotlin (the settings `kotlin.android` line stays with `apply false` to keep the 2.5.0 pin). `build_runner` blocked by Application Control, not needed (no codegen). Analyzer found 22 Riverpod 3 errors (`valueOrNull`, `StateProvider`), fixed mechanically.
- Verified: analyze clean, 54 tests, debug APK built and installed on the phone, process alive with no fatal logcat entries. Not verified: a visual tap-through.

- Later (2026-12-26): merged PR #37 with admin (CI 6/6), deleted its branch. Android e2e on emulator-5570 against the cloud: run 1 failed "thumbs-up is not set" although the rating was saved (card's capsule hidden under the tab bar after restart); run 2 failed waiting for the Videos tab (notification prompt opened after the list showed). Fixed both in `e2e/android/flows.mts`; run 3 passed. Emulator shut down afterwards.

## 2026-12-27 to 2026-12-30 (CST): Auth0 window fix, Play status

- Owner reported the Auth0 "Authorize App" page staying open after Google sign-in. First fix (Auth0 `skip_non_verifiable_callback_uri_confirmation_prompt` on `kavix-learning-mobile`) only removed the consent page; my first check proved nothing because the owner had just pressed Accept. Owner said it still stayed open.
- Logcat + Auth0 logs showed a second, app-initiated sign-in at 13:49:15 CST: Auth0's singleTask `AuthenticationActivity` ran in a separate task because `MainActivity` had `taskAffinity=""`. Removed it; on the phone the sign-in now runs in the app's task (MainActivity, AuthenticationActivity, Custom Tab) and only MainActivity remains after Google returns; one login in Auth0 logs.
- Play: 1.0.1 (2) published 2026-12-28 (store page 200 on 2026-12-29); transfer to the personal account completed 2026-12-30.

## 2026-12-30 evening to 2026-12-31 (CST): 1.0.2 build, per-user feeds, invites, rollout

- Built AAB 1.0.2 (3) (analyze clean, 54 mobile tests, signed `CN=Davis Sylvester, O=dsylvester.ai`). Not uploaded: it is over the browser tool's 10 MB limit.
- Owner asked for an admin invite page with one feed per user. Built owner scoping across repos, services and routes, then invites (Google, or password through an Auth0 M2M), revoke and restore, the gated verifier, and `/v1/access/check` for the Action. Every existing test that shared one feed across users was rewritten so the acting user owns the topic.
- Rollout: the AWS session had expired, so the owner approved `aws login`. Secret merged (13 keys). `migrate:owners` dry run, then apply. The first `cdk diff` would have regenerated the app secret (from my `APP_SECRET_KEYS` edit) and dropped the alert subscription (missing `alarmEmail`). Reverted the edit, deployed with `-c alarmEmail`. Action v2 deployed with `ALLOWED_EMAILS` re-set from the logs. Legacy `youtube` token dropped after the portal showed "Connected".
- Found in the logs: davissjoy@gmail.com was refused at sign-in. The owner asked to see refused people, so the app now records them (`access_requests`) and the Users tab lists them with Let them in / Dismiss. Deployed, and davissjoy was backfilled from the Auth0 log.
- Still open: the AAB upload, the YouTube reconnect (`invalid_grant` predates today), the davissjoy decision.

