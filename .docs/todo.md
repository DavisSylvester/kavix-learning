## Open

- [ ] Put the Anthropic API key in the cloud secret — blocked on the owner adding `ANTHROPIC_API_KEY` to `.env`; then merge it into `youtube-digest-app-prod` and force a new ECS deployment
- [ ] Run `aluminum-extrusions` e2e against the cloud (`E2E_BASE_URL=https://digest.dsylvester.ai`) — waits on the Anthropic key
- [ ] Add Google OAuth redirect URI `https://digest.dsylvester.ai/oauth/google/callback` — owner, in Google Cloud Console
- [ ] Click "Connect YouTube" on the web Subscriptions page (cloud and/or local) — owner; old yt-sub-digest token expired
- [ ] Confirm the 05:00 CST daily digest cron ran in the cloud — check `/youtube-digest/api-prod` logs the morning after deploy
- [ ] Release signing for the Android APK — release build currently uses the debug key
- [ ] iOS build of the mobile app — not configured; must run on the LAN Mac mini over SSH
- [ ] Decide whether to delete the 48 orphaned videos from the deleted e2e "Aluminum" topic (local and cloud)
- [ ] Review the pre-existing untracked May 2026 docs (`docs/api-spec.md`, `docs/implementation-plan.md`, `docs/superpowers/plans/2026-05-16-p*.md`, `ui/memory.md`) — left out of the commit on purpose

## Done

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
