import { Type, type Static } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';

export const EnvSchema = Type.Object({
  NODE_ENV: Type.Union([Type.Literal('development'), Type.Literal('production'), Type.Literal('test')], {
    default: 'development',
  }),
  LOG_LEVEL: Type.String({ default: 'info' }),
  PORT: Type.Number({ default: 3101 }),
  CORS_ORIGINS: Type.String({ default: 'http://localhost:4200' }),

  MONGO_URI: Type.String({ default: 'mongodb://127.0.0.1:27027' }),
  MONGO_DB: Type.String({ default: 'youtube-daily-digest' }),

  YOUTUBE_API_KEY: Type.String({ default: '' }),

  /** Local AI server (llama.cpp `llama-server` / any OpenAI-compatible `/v1` server). Tried first. */
  LOCAL_AI_BASE_URL: Type.String({ default: 'http://127.0.0.1:11434' }),
  /** Model id on the local server; empty = first model the server lists. */
  LOCAL_AI_MODEL: Type.String({ default: '' }),
  LOCAL_AI_TIMEOUT_MS: Type.Number({ default: 120000 }),
  /** `claude` = use Claude when the local server can't be reached; `none` = never. */
  RANKER_FALLBACK: Type.Union([Type.Literal('claude'), Type.Literal('none')], { default: 'claude' }),
  CLAUDE_MODEL: Type.String({ default: 'claude-opus-5-5' }),

  AUTH0_DOMAIN: Type.String({ default: 'auth-mgmt-it.us.auth0.com' }),
  AUTH0_AUDIENCE: Type.String({ default: 'https://api.youtube-digest.local' }),
  /** Confidential M2M client for the Auth0 Management API (server only). Empty = no email/password invites and no Auth0 blocking on revoke. */
  AUTH0_MGMT_CLIENT_ID: Type.String({ default: '' }),
  AUTH0_MGMT_CLIENT_SECRET: Type.String({ default: '' }),
  /** The invite-only Auth0 database connection that email/password invites are created in. */
  AUTH0_DB_CONNECTION: Type.String({ default: 'youtube-digest-users' }),
  /** Shared secret the Auth0 post-login Action sends to POST /v1/access/check. Empty = that route is off. */
  ACCESS_CHECK_SECRET: Type.String({ default: '' }),

  RESEND_API_KEY: Type.String({ default: '' }),
  EMAIL_FROM: Type.String({ default: '' }),
  EMAIL_TO: Type.String({ default: '' }),
  APP_BASE_URL: Type.String({ default: 'http://localhost:3101' }),
  WEB_BASE_URL: Type.String({ default: 'http://localhost:4200' }),
  /** HMAC secret for the one-click rating links in digest emails. Empty = links disabled. */
  RATING_LINK_SECRET: Type.String({ default: '' }),
  /**
   * Auth0 subject of the admin: they manage invites, and only their digests go out by email and Telegram. More
   * subjects may follow, comma-separated: the admin's other sign-ins, which share the admin's feed. Empty = no
   * admin (development: everyone may manage users and every digest is sent).
   */
  OWNER_SUB: Type.String({ default: '' }),
  /** Wait this long after a verdict before tuning the topic (more verdicts in the window merge into one tune). */
  TUNE_DEBOUNCE_MS: Type.Number({ default: 120000 }),
  /** Most automatic refined searches per Pacific-time day (each costs ~101 YouTube units). */
  REFINE_DAILY_CAP: Type.Number({ default: 30 }),
  /** Better picks kept from each refined search. */
  BETTER_PICKS_PER_REFINE: Type.Number({ default: 5 }),
  /** The YouTube Data API daily quota of the API-key project. */
  YOUTUBE_DAILY_QUOTA: Type.Number({ default: 10000 }),
  /** Ask "Tune this topic?" after this many dislikes in a topic since the user last reviewed it. */
  TUNE_PROMPT_AFTER: Type.Number({ default: 3 }),
  /** Firebase service account JSON (one line) for push notifications through FCM. Empty = push off. */
  FCM_SERVICE_ACCOUNT_JSON: Type.String({ default: '' }),

  TELEGRAM_BOT_TOKEN: Type.String({ default: '' }),
  TELEGRAM_CHAT_ID: Type.String({ default: '' }),

  /** Google OAuth client for the YouTube subscriptions source (Data API, user consent). */
  GOOGLE_CLIENT_ID: Type.String({ default: '' }),
  GOOGLE_CLIENT_SECRET: Type.String({ default: '' }),
  GOOGLE_REDIRECT_URI: Type.String({ default: 'http://localhost:3101/oauth/google/callback' }),

  /** Daily digest schedule (cron, in DIGEST_TZ). Empty = no in-process schedule. */
  DIGEST_CRON: Type.String({ default: '' }),
  DIGEST_TZ: Type.String({ default: 'America/Chicago' }),
  /** Weekly tuning summary schedule (cron, in DIGEST_TZ). Empty = no in-process schedule (AWS uses EventBridge). */
  WEEKLY_CRON: Type.String({ default: '' }),

  /** Where digest HTML copies are written. Empty = `reports/` next to `src/`. In Lambda: `/tmp/reports`. */
  REPORTS_DIR: Type.String({ default: '' }),
  /** Name of the worker Lambda. Set = user-started runs are sent there; empty = they run in-process. */
  WORKER_FUNCTION_NAME: Type.String({ default: '' }),
  /** True only in the worker Lambda: enables `POST /events`, the job entry point. */
  WORKER_MODE: Type.Boolean({ default: false }),
  /** Value CloudFront sends in `X-Origin-Verify`. Set = every request except /health must carry it. */
  ORIGIN_VERIFY_VALUE: Type.String({ default: '' }),
});

export type AppEnv = Static<typeof EnvSchema>;

/** Read and validate configuration. Unknown keys are ignored; numbers are converted from strings. */
export function loadEnv(source: Record<string, string | undefined> = Bun.env): AppEnv {
  const legacy: Record<string, string | undefined> = {
    // Older .env files used OLLAMA_* for the local AI server.
    LOCAL_AI_BASE_URL: source['LOCAL_AI_BASE_URL'] ?? source['OLLAMA_BASE_URL'],
  };
  const merged: Record<string, unknown> = {};
  for (const key of Object.keys(EnvSchema.properties)) {
    const value = legacy[key] ?? source[key];
    if (value !== undefined && value !== '') {
      merged[key] = value;
    }
  }
  return Value.Parse(EnvSchema, merged);
}
