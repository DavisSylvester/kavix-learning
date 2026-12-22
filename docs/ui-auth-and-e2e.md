# Web UI: Auth0 sign-in and e2e

- Auth0 values (public) live in `ui/src/app/config/auth0.config.ts`; SPA uses Authorization Code + PKCE, refresh tokens, localStorage cache.
- `authHttpInterceptorFn` attaches the bearer token to `/v1/*` and `http://localhost:3101/v1/*`. `/ready` and `/health` are unauthenticated (proxied in `ui/proxy.conf.json`).
- `authGuard` (`ui/src/app/auth/auth.guard.ts`) sends signed-out users to `/login` instead of auto-redirecting (avoids a loop when the allowlist Action denies access). Auth0 callback errors are shown on `/login`.
- Run: `bun run api` (repo root), `npm start` in `ui/`, then `npx playwright test` in `e2e/` (credentials in repo-root `.env.e2e.local`: `E2E_WEB_EMAIL`, `E2E_WEB_PASSWORD`). `E2E_KEEP=1` keeps the created topic.
- Unit tests: `bun test` in `ui/` (`bunfig.toml` preloads `@angular/compiler`).
- The aluminum e2e needs a valid `YOUTUBE_API_KEY` in the API's `.env`; searches fail otherwise ("API key not valid").
