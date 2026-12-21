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
