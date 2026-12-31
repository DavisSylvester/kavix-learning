## Open

- [ ] Upload AAB 1.0.2 (3) to Play production — `mobile/build/app/outputs/bundle/release/app-release.aab`, built 2026-12-30 and signed with the upload key; owner uploads it (over the 10 MB browser limit), declares "Device or other IDs" in Data safety, and confirms before review
- [ ] Reconnect YouTube on the Subscriptions page — the 2026-12-30 05:01 subscription run failed with `invalid_grant` (Google no longer accepts the stored refresh token); needs the owner's Google consent
- [ ] Decide on davissjoy@gmail.com — refused at Google sign-in 2026-12-30 22:59 CST from the Android app; shows under Manage > Users > Tried to sign in (Let them in / Dismiss)
- [ ] First live invite — the invite path has not run in prod yet; the first real invite from Manage > Users tests it (owner)
- [X] Per-user feeds + Manage > Users (invite, revoke, restore, refused sign-ins) — 124 API tests, 44 UI tests, local Playwright 2/2, cloud pages-smoke 1/1
- [X] Rollout to prod 2026-12-30/31 — M2M `kavix-learning-invites` (token showed the 4 scopes), secret merged (13 keys), Atlas migrated (5 topics, 97 runs, 4,555 run videos…), CDK deployed twice, Action v2 deployed and bound, owner's portal shows the Users tab and the davissjoy request (checked in Chrome)

## Mobile toolchain upgrade (2026-12-26)

- [X] Auth0 login window stays open after Google sign-in — fixed by removing `taskAffinity=""` from MainActivity (PR `fix/mobile-auth-single-task`) and skipping the consent prompt on the Auth0 app; verified on the USB phone: one task, Chrome tab closes, one login in Auth0 logs
- [X] Play transfer Davaco → personal account — complete 2026-12-30 (Console notice); Kavix Learning on Production there
- [X] 1.0.1 (2) public on Play — "App update published" 2026-12-28, store page returns 200
- [ ] Delete YouTube Daily Digest (`ai.dsylvester.digest`) from the personal account — owner said yes 2026-12-24; irreversible, confirm before doing it
- [ ] Release 1.0.2: rebuild the AAB with the new toolchain + auth fix, declare "Device or other IDs" in Data safety, upload from the personal account

- [X] PR #37 merged with admin 2026-12-26 (aaf9e84), branch deleted
- [X] Android e2e on merged main — passed on emulator-5570 (1.9 min) after two test-script fixes (PR `fix/android-e2e-scroll-and-permission`)
- [X] AGP 9.5.3 / Kotlin 2.5.0 / Gradle 9.9.4 / compileSdk+targetSdk 37, built-in Kotlin — debug APK builds with no warnings; aapt badging shows compileSdk 37, targetSdk 37, minSdk 36
- [X] All pub packages at latest (Riverpod 3, go_router 18) — `flutter analyze` clean, `flutter test` 54 pass; installed on the USB phone, launched, no crash in logcat
- [ ] Tap through the main screens on the phone with the upgraded build — not yet seen on screen
- [ ] Optional: upgrade the Flutter SDK (3.47.2) — machine-wide, owner's call
- [ ] Rebuild the release AAB with the new toolchain before the next Play upload

## Go-live and Android e2e (2026-12-25)

- [X] PR #34 merged with admin 2026-12-25 (b639476)

- [X] `OWNER_SUB` set in Secrets Manager `kavix-learning-app-prod` (owner's Google sign-in `google-oauth2|113462336056896342775`) — read back by key, value matches
- [X] Deployed with CDK twice on 2026-12-25 (search feedback, then no_match) — stack `kavix-learning-app-prod` OK, `/ready` 200, schedules `daily-digest` and `weekly-summary` exist
- [X] Star ratings converted on Atlas — `migrate:ratings`: 2 ratings, 2 created, 0 skipped
- [X] Android e2e `e2e/tests/android-mobile.spec.ts` — passes on emulator-5570 against the cloud (sign in, real playback past 0:05, Like, persisted after restart, Doesn't match hides)
- [X] Video walkthrough via playwright-video — `e2e/ai/video-results/kavix-learning-android-12-25-2026.mp4` (4:05, glass design, 4 scenes), recorder exit 0
- [X] "Doesn't match criteria" (reason `no_match`) — server, mobile (tile + player), web; 100 API / 38 web / 51 mobile tests pass
- [X] Glass redesign of the mobile video list + player — panel (UI/UX, mobile, graphic artist) signed off after 6 rounds, `docs/design/mobile-glass-review.md`; e2e + final video pass on it
- [ ] Design follow-ups the panel agreed: dark mode, glass mini player, optional brand display font (needs font files)
- [X] Android `minSdk` 36 (owner's choice) — APK badging shows `minSdkVersion:'36'`
- [ ] Weekly / daily emails are off in the cloud — `EMAIL_FROM` / `EMAIL_TO` are empty in the CDK env; set them (with a Resend-verified sender) to send any email
- [X] Push notifications — Firebase project `kavix-learning`, Android app registered, `fcm-sender` key in the secret, Lambdas restarted; test message delivered to the emulator 2026-12-25 12:17 CST
- [ ] Play Data safety: declare "Device or other IDs" (the FCM token) — owner's declaration, before the next Play upload
- [ ] Publish 1.0.2 (3) after 1.0.1 (2) clears review (owner's choice 2026-12-25) — AAB built 12:29 CST at `mobile/build/app/outputs/bundle/release/app-release.aab` (55 MB, push on, minSdk 36). Owner uploads it to a new Production release, declares "Device or other IDs" in Data safety, then send for review
- [ ] 1.0.1 (2) in Production review since 2026-12-25 (full rollout, 177 countries); app still in the Davaco account while the transfer to the personal account completes
- [X] Play: minSdk 36 (Android 16+) — approved by the owner 2026-12-25
- [X] Version 1.0.2 (3) in `mobile/pubspec.yaml` — PR #36 (`release/mobile-1.0.2`), CI 6/6 green; merged with admin at session close 2026-12-25
- [X] Screenshots of all 14 mobile screens — `docs/images/mobile-screens/01..14-*.png` plus `docs/images/mobile-screens-overview.png`, captured by `e2e/android/screens.mts`; committed with PR #36
- [ ] Screenshot findings: Stats still shows star ratings (thumbs elsewhere); Digest, Runs, Stats, Blocked and Settings are not fully glass; the mini player covers the bottom of lists
- [ ] Davaco payments profile "urgent issue" (Play Console, 2026-12-19): Google wants tax-verification documents for Davaco, LP (W-9/EIN letter) — owner only; does not block the app (free, $0 earnings) and stops mattering for Kavix once the app moves to the personal account
- [ ] Play account transfer Davaco (8684779075444484095) → personal (5565538288124404703) — in progress, owner


- [X] Connect YouTube in the cloud — Web OAuth client, connected 2026-12-21; cloud subscription run 878c856c succeeded (149 found, 31 emailed, ranker claude)
- [ ] Click "Connect YouTube" on the web Subscriptions page (cloud and/or local) — owner; old yt-sub-digest token expired
- [ ] Confirm the 05:00 CST daily digest cron ran in the cloud — check `/youtube-digest/api-prod` logs the morning after deploy
- [X] Release signing for the Android app — upload key in mobile/android (git-ignored), Gradle reads key.properties; AAB verified with jarsigner 2026-12-21
- [ ] iOS build of the mobile app — not configured; must run on the LAN Mac mini over SSH
- [ ] Decide whether to delete the 48 orphaned videos from the deleted e2e "Aluminum" topic (local and cloud)
- [ ] Review the pre-existing untracked May 2026 docs (`docs/api-spec.md`, `docs/implementation-plan.md`, `docs/superpowers/plans/2026-05-16-p*.md`, `ui/memory.md`) — left out of the commit on purpose

- [X] SNS email subscription for `youtube-digest-alerts-prod` confirmed by owner — still confirmed after the 2026-12-22 deploy
- [ ] Watch first CI run on `main` after the PR #20 merge
- [X] Dependabot fix merged (PR #21) and deployed 2026-12-22 — live site serves the new main bundle; 0 open Dependabot alerts; alarms OK
- [X] Google OAuth → In production (project `yt-sub-digest`) 2026-12-22 — `/privacy` live (200, Playwright passes vs cloud); Branding home page + privacy links saved; Audience shows "In production" (verification not submitted; fine for owner-only use)
- [ ] Reconnect YouTube once on https://kavixlearning.dsylvester.ai Subscriptions page — the current refresh token was issued in Testing mode and still expires ~2026-12-28; tokens issued now don't expire weekly
- [X] PR #22 merged 2026-12-22 (`b2e31ea`); `main` matches prod
- [X] Phone's account dsylvesterviii@gmail.com added to Play list "Davis only" (now 2 users) and the invite accepted on the phone 2026-12-22 18:49 CST (page: "You're a tester")
- [ ] Install from Play on the phone — at 18:53 CST Play still said "Item not found" (tester access propagating); retry `market://details?id=ai.dsylvester.digest`, then confirm mobile sign-in
- [X] Dependabot #234/#237/#238 (domutils) — beasties ^0.5.7 override, PR #27; npm audit 0, ng build, 32 UI tests, CI green
- [ ] Plan the Angular 22 upgrade, then drop the `ui/package.json` overrides (tar, glob, minimatch, css-what, semver@7, beasties)
- [ ] Optional ops: Atlas backups for the shared BJJ cluster (check tier), YouTube API quota watch, missed-run retry if the task restarts at 05:00

## Done

- [X] Dependabot alerts (162 open, all in `ui/package-lock.json`) — Angular 21.2.1→21.2.28 / CLI 21.2.34 via `npm update` + `npm audit fix`; 19 left in CLI/build transitive deps forced with `overrides`; lockfile checked against every alert's vulnerable range (0 match); `npm audit` 0; `bun test` 32 pass; `ng build` no warnings

- [X] CloudWatch alarms + SNS alerts — deployed 2026-12-21 23:58 CST; 4 alarms (no-healthy-targets, api-5xx, error-logs, digest-missed) all OK; `/health` `/ready` 200
- [X] CI workflow `.github/workflows/ci.yml` — API lint/typecheck/test, UI test/build, infra typecheck, mobile analyze/test; same commands pass locally (54, 32, 35 tests)
- [X] PR #20 conflict with main (`8d49454` untracks `.claude/settings.json`) — resolved by merging main and keeping the file untracked

- [X] Anthropic key in the cloud secret — copied from `.env` `ANTHROPIC_API_KEY_DAVIS` on 2026-12-21; ECS redeployed
- [X] Cloud aluminum e2e — Playwright passed against https://digest.dsylvester.ai; run log `ranker: claude`, 49 found
- [X] Runs no longer fail when the HTML report can't be saved — `/app/reports` created in the image; `saveDigestReport` logs and continues; 54 tests pass

- [X] Merge yt-sub-digest into this repo — imports ran (ratings 2, prefs 3, queue 2, blocks 3, overrides 6); backend 51 tests pass
- [X] MongoDB storage — SQLite import 4 topics / 386 videos / 28 runs, idempotent re-run checked
- [X] Local AI first, Claude fallback — ranking tests pass; local e2e run reported `ranker: local`
- [X] Auth0 apps, API, connections, Action, test users — provisioner token check and Universal Login sign-ins pass
- [X] Web e2e: sign in + "Aluminum extrusions projects" within 365 days — Playwright passed (48 videos)
- [X] Flutter app with in-app YouTube player — analyze clean, 35 tests, sign-in on emulator and on a USB phone
- [X] UI build warnings fixed — `ng build` prints no warnings; 32 UI tests pass
- [X] Deploy to AWS — stack `youtube-digest-app-prod` up; `/health` and `/ready` 200 through CloudFront
- [X] Copy local data to Atlas `youtube_digest` — per-collection counts matched (topics 4, videos 626, runs 29, runVideos 792)
- [X] Auth0 web app allows `https://digest.dsylvester.ai` — `/authorize` probe 302; cloud `pages-smoke` passed

## Google Play (internal testing, owner only)
- [X] Play app `ai.dsylvester.digest` created in "Davis Sylvester III" account, tester list "Davis only", release 1 (1.0.0) published — Console shows "Available to internal testers" 2026-12-21 21:04 CST
- [ ] Owner installs via opt-in link https://play.google.com/apps/internaltest/4701340510238014299 — uninstall the sideloaded `ai.dsylvester.digest` and old `com.davisylvester.youtube_daily_digest` first (signature mismatch)
- [ ] Verify mobile sign-in with new package/Auth0 callback — waiting on owner
- [ ] Back up the Play upload key off this laptop — Drive folder `youtube-digest-play-upload-key` created in dsylvesteriii@gmail.com My Drive (2026-12-22); the browser tool refuses to upload key files, so the owner drags in `.docs/keys/upload-keystore.jks` and `key.properties`
- [ ] Optional: store listing, privacy policy (/privacy page), app content forms so the app shows its real name instead of "(unreviewed)"

## Rename to Kavix Learning (2026-12-22)
- [X] Code rename (name, ids, AWS prefix, domain, Dart/Kotlin/iOS packages) — all local checks green
- [X] Auth0 apps/API renamed and new domain + Android callback allowed — read back via CLI; vault updated
- [X] Google OAuth client redirect URI + consent branding — "OAuth client saved", "Branding changes saved!"
- [X] New stack `kavix-learning-app-prod` live at https://kavixlearning.dsylvester.ai — health/ready 200, cloud Playwright 3/3
- [ ] Confirm the SNS email for topic `kavix-learning-alerts-prod` — waiting on owner (subscription PendingConfirmation)
- [ ] Create the Play app `ai.dsylvester.kavixlearning` — waiting on owner to accept the two declarations; then internal track + "Davis only" list, owner uploads the AAB
- [ ] Install the new app on the phone and sign in — after the internal release
- [ ] Rename GitHub repo to `kavix-learning` and update the remote; owner renames the local folder after the session
- [X] Delete old stack `youtube-digest-app-prod` — 2026-12-23 (CST), owner approved; `stack-delete-complete`, bucket and log group gone, no `digest.dsylvester.ai` records left in Route 53 (leftover ACM validation CNAME removed); kavixlearning `/health` 200 after
- [ ] Retained old secrets `youtube-digest-app-prod` and `youtube-digest-origin-verify-prod` are scheduled for deletion on 2027-01-22 (recoverable until then with `aws secretsmanager restore-secret`); nothing to do unless one is needed back
- [X] Remove old URLs from Auth0 (`digest.dsylvester.ai`, `ytdigest://…ai.dsylvester.digest`) and the Google client — 2026-12-23, owner approved; Auth0 read back (SPA: localhost + kavixlearning; Native: kavixlearning:// only); Google client reloaded shows only localhost:3101 and kavixlearning redirect URIs. Old Play app `ai.dsylvester.digest` can no longer sign in
- [ ] Retire the old Play app `ai.dsylvester.digest` (unpublish) — ask the owner first


## Search window fix (2026-12-23)

- [X] Repeat search on "Aluminum extrusion" returns results — PR #24 merged (b86af93), deployed; run 039a41e7 (2026-12-23 01:13 CST): publishedAfter 2025-12-23, 96 found (49 "aluminum extrusion how to build", 47 "aluminum workbench"), 12 shortlisted, 6 in digest, ranker claude, oldest 2026-04-17
- [X] Kavix Learning Play app created (app id 4975616574540355346), internal testing track 4700913875663825327 with "Davis only" list; release 1 (1.0.0) published to internal testers 2026-12-23 — join link https://play.google.com/apps/internaltest/4700913875663825327
- [ ] Install Kavix Learning from Play on the phone and sign in — join link opened on RZCY32CGY0E; owner accepts and installs
- [ ] Unpublish old Play app `ai.dsylvester.digest` — it can no longer sign in; ask the owner first
- [X] Query typo "excursion" → "extrusion" — PUT /v1/queries returned 200; topic read back shows "aluminum extrusion how to build"

## Lambda move (2026-12-23)

- [X] API and worker on Lambda, CloudFront switched, ECS/ALB/VPC removed — live /health /ready 200, Playwright 3/3, Aluminum extrusion 95 found, no ECS/ALB/VPC left (checked with the AWS CLI)
- [X] Internal ALB upgrade path documented — docs/aws-upgrade-path-internal-alb.md
- [ ] First scheduled digest on Lambda (2026-12-23 05:00 CST) — check the worker log for "Daily digest finished" and that only one digest arrived
- [X] Merge PR #25 `feature/lambda-move` — owner asked 2026-12-24; merged with admin at session close
- [ ] "Logo service" on Lambda — owner named it; no service by that name exists in this repo or D:/projects/davisSylvester; waiting on which service they mean

## Play production release (2026-12-23/24)

- [X] AAB 1.0.1 (2) on the production track — Play shows "Ready to release", API 26+, target SDK 36, 9.49 MB
- [X] Store listing, App content (sign-in details, target audience, data safety, ratings, ads, health) — App content "You're all caught up"; store listing "Ready to send for review"
- [X] Data-deletion URL resolves — DNS fixed 2026-12-23 05:31 CST; Publishing overview "Your changes can now be sent for review"
- [X] Click "Submit 11 changes for review" — submitted; Play Console home 2026-12-25 shows "Publishing submissions: 1 app, 1 in review", Production 0 apps
- [ ] Declare trader status (owner chose "not a trader" 2026-12-24) — blocked: "Get started" is disabled with "Only the account owner can declare the trader status"; the Chrome profile used is not the account owner. Console calls 8684779075444484095 an *Organization account* with Davaco users (davaco.developer@gmail.com, expired davaco.com invites, ct-expense-publisher service account); owner must sign in as the account owner, and confirm "not a trader" still fits an organization account
- [ ] Verify the reviewer account signs in without MFA — 2026-12-24: reviewer has 0 MFA enrollments, no MFA in repo Action code, e2e users in the same group passed cloud sign-in 2026-12-23; tenant MFA policy unread (provisioner M2M has only user scopes; CLI session expired). Final proof: owner signs in once as the reviewer
- [ ] Optional: Auth0 Action `youtube-digest-allowlist` deny message still says the old name — change to "Kavix Learning"

## AI-assisted search feedback (design: docs/search-feedback-design.md)

- [X] Phase 1 feedback capture — backend 76 tests, UI build + 32 tests, flutter analyze clean + 40 tests
- [X] Set `OWNER_SUB` and run `migrate:ratings` — done 2026-12-25, see Go-live section
- [X] Phase 1 merged with admin as PR #28 (`f7b0c34`), CI 6/6 green
- [X] Phase 2 taste profile (Claude) and rerank — debounced tune job, topic_profiles, ranker taste block; 81 API tests
- [X] Phase 2 merged with admin as PR #29 (`5d26e8e`), CI 6/6
- [X] Phase 3 refine and Better picks (quota guard) — 85 API tests, UI 34, mobile 42
- [X] Phase 3 merged with admin as PR #30 (`816acb9`), CI 6/6
- [X] Phase 4 suggestions panel, approve/reject, tune prompt — 89 API tests, UI 35, mobile 43
- [X] Phase 4 merged with admin as PR #31 (`2df2131`), CI 6/6
- [X] Phase 5 weekly email — weekly job + Sunday 08:00 CST schedule in CDK; 92 API tests
- [ ] Deploy (cdk) to create the weekly schedule, then invoke the worker once with `{"type":"weekly"}` to see the email
- [X] Phase 6 push notifications (FCM) code — devices API, FCM v1 sender, mobile registration/tap; 96 API tests, mobile 45, debug APK builds
- [X] Create the Firebase project and service account for push — done 2026-12-25, see Go-live section
- [ ] Declare "Device or other IDs" (FCM token) in Play Data safety once push ships

