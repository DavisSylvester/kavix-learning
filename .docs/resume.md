# Resume

## Where to pick up

2026-12-31 (CST): per-user feeds and Manage > Users are live in prod (PR from `feature/user-invites`, merged with
admin). Next action is the owner's: upload AAB 1.0.2 (3) to Play, reconnect YouTube, and decide on davissjoy@gmail.com
under Manage > Users. Files: `src/services/{access,invites}.service.mts`, `src/repository/{invites,access-requests}.repository.mts`,
`src/auth/{auth0-management.client,access-gated-verifier}.mts`, `src/api/routes/admin.routes.mts`,
`src/scripts/migrate-owners.mts` (`bun run migrate:owners [--apply] [--drop-legacy-token]`),
`ui/src/app/pages/manage/*`, `infra/auth0/actions/youtube-digest-allowlist.js`. Tests: `src/__tests__/{users,migrate-owners}.test.mts`,
`e2e/tests/manage-users.spec.ts` (the second test needs `E2E_ACCESS_CHECK_SECRET` + `E2E_API_URL`; local only).
New secret keys in `kavix-learning-app-prod`: `AUTH0_MGMT_CLIENT_ID`, `AUTH0_MGMT_CLIENT_SECRET`, `ACCESS_CHECK_SECRET`
(values only in Secrets Manager and the Action's secrets). Deploy: `cd infra/aws && npx cdk deploy --profile dsylvesteriii -c alarmEmail=<owner email>`.
Vocabulary: "admin" = the first `OWNER_SUB`; "access request" = a refused Google sign-in.

2026-12-30 (CST): Kavix Learning is public on Play and now in the personal account. Next action: release 1.0.2 from the
personal account — bump `version:` in `mobile/pubspec.yaml` if needed, `cd mobile && flutter build appbundle --release
--dart-define-from-file=env/firebase.json`, owner uploads it, declares "Device or other IDs" in Data safety, then
confirm before sending for review. Auth0 window fix merged (see memory.md).

2026-12-26 (CST): mobile toolchain upgrade on `feature/mobile-toolchain-upgrade` (PR to `main`). Next action: tap through
the app on the phone (`cd mobile && flutter run -d RZCY32CGY0E --dart-define-from-file=env/firebase.json`), then merge.
Rebuild the release AAB with the new toolchain before any Play upload. Changed: `mobile/android/{settings.gradle.kts,
gradle.properties,gradle/wrapper/gradle-wrapper.properties,app/build.gradle.kts}`, `mobile/pubspec.{yaml,lock}`, 9 files
under `mobile/lib` (Riverpod 3 renames).

2026-12-25 (CST, close): everything is merged to `main` (PR #36 = version 1.0.2 (3) + screenshots). Cloud is green.
Next action: when Play shows 1.0.1 (2) approved (Davaco account, Chrome `u/3`), the owner uploads
`mobile/build/app/outputs/bundle/release/app-release.aab` (1.0.2 (3); rebuild with
`flutter build appbundle --release --dart-define-from-file=env/firebase.json` if it is gone) to a new Production
release and declares "Device or other IDs" in Data safety; then send for review (confirm with the owner first).
Screens: `cd e2e && ANDROID_SERIAL=emulator-5570 node android/screens.mts` (dev aid).

2026-12-25 (CST, later): search feedback is LIVE (OWNER_SUB set, deployed, ratings migrated). Android e2e + video
work (`docs/android-e2e.md`; run on your own emulator, e.g. `Pixel_API_36` on port 5570, `ANDROID_SERIAL=emulator-5570`).
Next: owner decisions on cloud email (EMAIL_FROM/EMAIL_TO), Firebase for push, and whether minSdk 36 ships to Play.
Android e2e: `cd e2e && ANDROID_SERIAL=emulator-5570 npx playwright test android-mobile`.

Earlier the same day:

2026-12-25 (CST): AI-assisted search feedback (`docs/search-feedback-design.md`), all 6 phases built and merged
(PRs #28–#33). To make it live in the cloud:
1. Put `OWNER_SUB` (owner's Auth0 sub) in Secrets Manager `kavix-learning-app-prod`, deploy with CDK (adds the weekly
   schedule), then `bun run migrate:ratings` against Atlas (stars → thumbs).
2. Push: create a Firebase project with an Android app `ai.dsylvester.kavixlearning`, put its service-account JSON (one
   line) in the secret as `FCM_SERVICE_ACCOUNT_JSON`, and build the app with `--dart-define=FIREBASE_API_KEY=...
   FIREBASE_APP_ID=... FIREBASE_SENDER_ID=... FIREBASE_PROJECT_ID=...` (public values; no google-services.json needed).
   Play Data safety then needs "Device or other IDs" (the FCM token) declared.

Earlier:

2026-12-24 (CST): the Play production release of Kavix Learning 1.0.1 (2) is fully prepared but **not submitted**.
Next action: owner says yes, then in Play Console (app 4975616574540355346) Publishing overview click
"Submit 11 changes for review". Managed publishing is off, so it goes public as soon as Google approves.
PR #25 (Lambda) and the play-production-release PR were merged to `main` with admin at session close.

## Paths

- Repo: `D:\projects\davisSylvester\youtube-daily-digest` (trunk `main`)
- Backend `src/` (Bun + Elysia, composition root `src/container.mts`); web `ui/` (Angular 21); mobile `mobile/` (Flutter);
  e2e `e2e/` (Playwright CLI); AWS `infra/aws/` (CDK); Auth0 Action source `infra/auth0/actions/`.
- Docs: `docs/api-v2.md` (API contract), `docs/deploy-aws.md`, `docs/subscriptions.md`, `docs/ui-auth-and-e2e.md`,
  `docs/merge-yt-sub-digest-plan.md`, `mobile/README.md`.
- Outside the repo: Auth0 vault `C:\Users\davis\.claude\.vault\knowledges-bases\auth0\` (`main.md`,
  `tenant-auth-mgmt-it.md`); sibling `D:\projects\davisSylvester\bjj-open-mat\infra` (CDK style reference, owns the
  Atlas cluster); the merged yt-sub-digest source was deleted locally on 2026-12-21; its history is on GitHub branch
  `archive/yt-sub-digest` (commit `efdefe8`).

## Files changed this session (by area)

- Backend: rewritten on MongoDB + DI; new repositories, services, routes, ranking (local AI + Claude), Auth0 JWT
  verification (`src/auth/jwks-token-verifier.mts`, `src/api/auth.plugin.mts`), subscription runner, Telegram notifier,
  importers (`src/scripts/import-sqlite.mts`, `import-yt-sub-digest.mts`). Drizzle/SQLite code deleted.
- `Dockerfile`, `.dockerignore`: API image on `oven/bun:1.5-slim`, port 3101.
- UI: Auth0 login, guard, interceptor, v2 pages; `ui/angular.json` budgets raised.
- Mobile: Auth0, Dio interceptor, all features, YouTube player overlay; Android minSdk 26; debug-only cleartext config.
- e2e: `playwright.config.ts` honours `E2E_BASE_URL`.
- `infra/aws/`: single stack `kavix-learning-app-prod` (old `youtube-digest-app-prod` deleted 2026-12-23; digest.dsylvester.ai is offline) (Lambda api + worker functions, EventBridge Scheduler, S3 + CloudFront, ACM, Route 53, secrets; no VPC/ALB/ECS since 2026-12-23).
- Play release (2026-12-24): `mobile/pubspec.yaml` 1.0.1+2 + flutter_launcher_icons; `mobile/assets/branding/` (icon,
  feature graphic, 3 phone screenshots, mark.svg); regenerated Android mipmaps/adaptive icon and iOS AppIcon set;
  `app_config.dart` privacyPolicyUrl/supportEmail; privacy + delete-account links in sign-in and settings screens;
  `ui/.../privacy` invite-only text + `#account-deletion` section; `ui/src/app/app.config.ts` anchor scrolling.
- `.gitignore`: `.env.*.local`, `infra/aws/cdk.out`, `.config/`, `.claude/*settings*.json`.

## Commands

```bash
docker compose up -d mongo                     # local Mongo on 127.0.0.1:27027
bun run api                                    # API on :3101 (/health, /ready, /swagger)
cd ui && npm start                             # web on :4200 (proxies /v1)
NODE_ENV=test bun test                         # backend tests (needs .env.test.local)
bun run lint && bun run typecheck
cd ui && npx ng build && bun test
cd mobile && flutter analyze && flutter test
cd mobile && flutter build appbundle --release --dart-define=API_BASE_URL=https://kavixlearning.dsylvester.ai
cd e2e && npx playwright test aluminum-extrusions                       # local
cd e2e && E2E_BASE_URL=https://kavixlearning.dsylvester.ai npx playwright test pages-smoke   # cloud
# AWS (profile pinned in cdk.json; synth fails unless account = 318205107378)
aws login --profile dsylvesteriii
cd ui && npx ng build          # the stack uploads ui/dist/kavix-learning-ui/browser
cd infra/aws && npx cdk deploy --profile dsylvesteriii -c alarmEmail=<owner email>   # omit the email and the alert subscription is removed
```

USB phone over the local API instead of the cloud: `adb reverse tcp:3101 tcp:3101` and build with
`--dart-define=API_BASE_URL=http://127.0.0.1:3101`.

## Vocabulary

- **Topic**: a saved search with queries, priority and `maxAgeDays`. **Run**: one execution of a topic's queries.
- **Local AI server**: the llama.cpp server on the LAN; code and env still accept the old `OLLAMA_BASE_URL` name.
- **Subscriptions run**: ranks new uploads from the owner's YouTube subscriptions (needs Google OAuth).
- **Origin verify**: the `X-Origin-Verify` header CloudFront adds; the API Lambda returns 403 without it (except `/health`).
- **Worker**: the `kavix-learning-worker-prod` Lambda that runs searches, subscription runs and the 05:00 digest (`POST /events`).
- **Dispatcher**: `IJobDispatcher`; Lambda invoke in AWS (`WORKER_FUNCTION_NAME` set), in-process locally.
- **Verdict**: a thumbs up/down with reason chips (`feedback` collection; replaced the 1-5 stars).
- **Taste**: per-user learned rules (`taste_rules`): hard hides (`channel_block`, `seen`) and soft weights (`channel`,
  `pattern`, `duration_cap`), scope `global` or a topic id. **Taste profile**: Claude's wants/avoids per user+topic.
- **Tune**: the debounced Claude call after verdicts (`tune` worker job, generation counter in `topic_profiles`).
  **Refine**: the one-page search of the tune's refined query that fills **Better picks**.
- **Suggestion**: a proposed query change (`query_suggestions`); only `OWNER_SUB` accepts or rejects.

## Rules and patterns

- Repo CLAUDE.md + global rules: strict TS, no `any`, explicit return types and access modifiers, one interface per
  file (`i-` prefix, `interfaces/` barrel), `.mjs` specifiers, TypeBox (not Zod), Winston in the backend, DI only,
  `/health` + `/ready` only, Angular standalone with separate html/scss, Flutter for mobile.
- Repositories wrap every call in `guard()` → `RepositoryError`. Routes stay thin; services orchestrate.
- Every AWS resource: name `kavix-learning-<name>-prod`, tags `application=kavix-learning`, `environment=prod`.
- Every Auth0 change: update the vault the same session; never record secrets.

## Environment (names only, never values)

- Local `.env` (git-ignored): YouTube key, Google OAuth client, Telegram, rating-link secret, Mongo URI.
- `.env.e2e.local`: Auth0 test user emails/passwords and the e2e provisioner client. `.env.test.local`: `MONGOMS_SYSTEM_BINARY`.
- AWS Secrets Manager `kavix-learning-app-prod`: all runtime values for the cloud API (Mongo URI is the BJJ cluster).
  New keys for search feedback: `OWNER_SUB`, `FCM_SERVICE_ACCOUNT_JSON` (optional). Tunables with defaults in
  `src/config/env.mts`: `TUNE_DEBOUNCE_MS` 120000, `REFINE_DAILY_CAP` 30, `BETTER_PICKS_PER_REFINE` 5,
  `YOUTUBE_DAILY_QUOTA` 10000, `TUNE_PROMPT_AFTER` 3, `WEEKLY_CRON` (local only).
- Versions: Bun 1.5.0, TypeScript 6.0.3 (typescript-eslint supports < 6.1), Angular 21, Flutter 3.47.2, CDK CLI 2.1100.
