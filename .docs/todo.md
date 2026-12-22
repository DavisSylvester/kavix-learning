## Open

- [X] Connect YouTube in the cloud — Web OAuth client, connected 2026-12-21; cloud subscription run 878c856c succeeded (149 found, 31 emailed, ranker claude)
- [ ] Click "Connect YouTube" on the web Subscriptions page (cloud and/or local) — owner; old yt-sub-digest token expired
- [ ] Confirm the 05:00 CST daily digest cron ran in the cloud — check `/youtube-digest/api-prod` logs the morning after deploy
- [X] Release signing for the Android app — upload key in mobile/android (git-ignored), Gradle reads key.properties; AAB verified with jarsigner 2026-12-21
- [ ] iOS build of the mobile app — not configured; must run on the LAN Mac mini over SSH
- [ ] Decide whether to delete the 48 orphaned videos from the deleted e2e "Aluminum" topic (local and cloud)
- [ ] Review the pre-existing untracked May 2026 docs (`docs/api-spec.md`, `docs/implementation-plan.md`, `docs/superpowers/plans/2026-05-16-p*.md`, `ui/memory.md`) — left out of the commit on purpose

- [ ] Confirm the SNS email subscription for `youtube-digest-alerts-prod` — owner clicks "Confirm subscription" in the AWS email; until then alarms fire to nobody
- [ ] Google OAuth consent screen → "In production" — in "Testing" Google expires the YouTube refresh token after 7 days and daily runs stop
- [ ] Watch first CI run on `main` after the PR #20 merge
- [ ] Merge the Dependabot fix PR (`fix/ui-dependabot-alerts`), then redeploy so the site ships Angular 21.2.28 — alerts close only once it is on `main`
- [ ] Google OAuth publish blocked: Branding page needs home page + privacy policy links; no `/privacy` page exists yet — owner to decide
- [ ] Plan the Angular 22 upgrade, then drop the `ui/package.json` overrides (tar, glob, minimatch, css-what, semver@7)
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
- [ ] Back up the Play upload key off this laptop — copies in `.docs/keys/` (git-ignored, 2026-12-21) are still on the same disk; owner to add to password manager
- [ ] Optional: store listing, privacy policy (/privacy page), app content forms so the app shows its real name instead of "(unreviewed)"
