/**
 * One-off, repeatable import of the sibling `yt-sub-digest` project (read-only) into this repo's MongoDB.
 * Idempotent: every document is upserted on a natural key, so running it twice changes nothing.
 *
 *   bun src/scripts/import-yt-sub-digest.mts [userId=legacy] [path/to/yt-sub-digest]
 *
 * Imports: ratings, channel/category scores (as preferences), the watch queue (for `userId`), blocked.json,
 * category-overrides.json and shorts-overrides.json. Also copies the Google OAuth client, the Telegram settings
 * (into this repo's git-ignored `.env`) and the YouTube refresh token (into the `oauthTokens` collection).
 * Secret values are only moved programmatically; they are never printed or logged.
 */
import { Database } from 'bun:sqlite';
import { resolve } from 'node:path';
import { auth as googleAuth, youtube } from '@googleapis/youtube';
import { loadEnv } from '../config/env.mjs';
import { logger } from '../config/logger.mjs';
import { MongoDatabase } from '../repository/mongo.mjs';
import { parseLegacyDate, ratingToScore, splitCategory } from './yt-sub-digest-mapping.mjs';

type RatingRow = { videoId: string; title: string; channelId: string; channelTitle: string; parentCategory: string; subCategory: string; rating: number; ratedAt: string };
type ChannelScoreRow = { channelId: string; channelTitle: string; avgRating: number };
type CategoryScoreRow = { category: string; avgRating: number };
type QueueRow = { videoId: string; title: string; channelTitle: string; thumbnailUrl: string; sortOrder: number; addedAt: string };
type BlockedJson = { id: string; type: 'video' | 'channel'; title: string; blockedAt: string };
type CategoryOverrideJson = { videoId: string; videoTitle: string; channelTitle: string; originalCategory: string; correctedCategory: string; correctedAt: string };
type ShortOverrideJson = { videoId: string; title: string; channelTitle: string; markedAt: string };

const userId: string = process.argv[2] ?? 'legacy';
const sourceDir: string = resolve(process.argv[3] ?? resolve(import.meta.dir, '..', '..', '..', 'yt-sub-digest'));
const repoEnvPath: string = resolve(import.meta.dir, '..', '..', '.env');
const now: Date = new Date();

async function readJson<T>(file: string): Promise<T[]> {
  const f = Bun.file(resolve(sourceDir, 'data', file));
  return (await f.exists()) ? ((await f.json()) as T[]) : [];
}

function parseEnvFile(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m?.[1]) map.set(m[1], (m[2] ?? '').replace(/^["']|["']$/g, ''));
  }
  return map;
}

/** Sets KEY=value lines in this repo's .env (replace if present, else append). Values are never logged. */
async function writeRepoEnv(values: Record<string, string>): Promise<string[]> {
  const file = Bun.file(repoEnvPath);
  let text = (await file.exists()) ? await file.text() : '';
  const written: string[] = [];
  for (const [key, value] of Object.entries(values)) {
    if (value === '') continue;
    const line = `${key}=${value}`;
    const re = new RegExp(`^${key}=.*$`, 'm');
    text = re.test(text) ? text.replace(re, () => line) : `${text}${text.endsWith('\n') || text === '' ? '' : '\n'}${line}\n`;
    written.push(key);
  }
  await Bun.write(repoEnvPath, text);
  return written;
}

const sqlite = new Database(resolve(sourceDir, 'data', 'digest.db'), { readonly: true });
const env = loadEnv();
const mongo = new MongoDatabase(env.MONGO_URI, env.MONGO_DB);
await mongo.connect();
const c = mongo.collections;

try {
  // --- ratings ---
  const ratings = sqlite.query<RatingRow, []>('SELECT videoId, title, channelId, channelTitle, parentCategory, subCategory, rating, ratedAt FROM ratings').all();
  for (const r of ratings) {
    await c.ratings.updateOne(
      { videoId: r.videoId, userId, topicId: null },
      { $set: { rating: r.rating, feedback: null, ratedAt: parseLegacyDate(r.ratedAt, now) } },
      { upsert: true },
    );
  }

  // --- preferences (channel + category scores) ---
  const channelScores = sqlite.query<ChannelScoreRow, []>('SELECT channelId, channelTitle, avgRating FROM channel_scores').all();
  const categoryScores = sqlite.query<CategoryScoreRow, []>('SELECT category, avgRating FROM category_scores').all();
  for (const s of channelScores) {
    await c.preferences.updateOne({ kind: 'channel', topicId: null, key: s.channelId }, { $set: { score: ratingToScore(s.avgRating), updatedAt: now } }, { upsert: true });
  }
  for (const s of categoryScores) {
    await c.preferences.updateOne({ kind: 'category', topicId: null, key: s.category }, { $set: { score: ratingToScore(s.avgRating), updatedAt: now } }, { upsert: true });
  }

  // --- watch queue ---
  const queue = sqlite.query<QueueRow, []>('SELECT videoId, title, channelTitle, thumbnailUrl, sortOrder, addedAt FROM watch_queue ORDER BY sortOrder ASC').all();
  for (const [position, q] of queue.entries()) {
    await c.queue.updateOne(
      { userId, videoId: q.videoId },
      {
        $set: { title: q.title, channelTitle: q.channelTitle || null, thumbnailUrl: q.thumbnailUrl || null, position },
        $setOnInsert: { addedAt: parseLegacyDate(q.addedAt, now) },
      },
      { upsert: true },
    );
  }

  // --- blocked + overrides ---
  const blocked = await readJson<BlockedJson>('blocked.json');
  for (const b of blocked) {
    await c.blocks.updateOne({ type: b.type, id: b.id }, { $set: { title: b.title || null }, $setOnInsert: { createdAt: parseLegacyDate(b.blockedAt, now) } }, { upsert: true });
  }
  const categoryOverrides = await readJson<CategoryOverrideJson>('category-overrides.json');
  for (const o of categoryOverrides) {
    const { parentCategory, subCategory } = splitCategory(o.correctedCategory);
    await c.overrides.updateOne(
      { kind: 'category', videoId: o.videoId },
      { $set: { channelId: null, channelTitle: o.channelTitle, title: o.videoTitle, parentCategory, subCategory, isShort: null }, $setOnInsert: { createdAt: parseLegacyDate(o.correctedAt, now) } },
      { upsert: true },
    );
  }
  const shortOverrides = await readJson<ShortOverrideJson>('shorts-overrides.json');
  for (const o of shortOverrides) {
    await c.overrides.updateOne(
      { kind: 'short', videoId: o.videoId },
      { $set: { channelId: null, channelTitle: o.channelTitle, title: o.title, parentCategory: null, subCategory: null, isShort: true }, $setOnInsert: { createdAt: parseLegacyDate(o.markedAt, now) } },
      { upsert: true },
    );
  }

  // --- counts: source vs Mongo ---
  const counts: Record<string, { source: number; mongo: number }> = {
    ratings: { source: ratings.length, mongo: await c.ratings.countDocuments({ userId, topicId: null, videoId: { $in: ratings.map((r) => r.videoId) } }) },
    'preferences(channel)': { source: channelScores.length, mongo: await c.preferences.countDocuments({ kind: 'channel', topicId: null, key: { $in: channelScores.map((s) => s.channelId) } }) },
    'preferences(category)': { source: categoryScores.length, mongo: await c.preferences.countDocuments({ kind: 'category', topicId: null, key: { $in: categoryScores.map((s) => s.category) } }) },
    queue: { source: queue.length, mongo: await c.queue.countDocuments({ userId, videoId: { $in: queue.map((q) => q.videoId) } }) },
    blocks: { source: blocked.length, mongo: await c.blocks.countDocuments({ $or: blocked.map((b) => ({ type: b.type, id: b.id })) }) },
    'overrides(category)': { source: categoryOverrides.length, mongo: await c.overrides.countDocuments({ kind: 'category', videoId: { $in: categoryOverrides.map((o) => o.videoId) } }) },
    'overrides(short)': { source: shortOverrides.length, mongo: await c.overrides.countDocuments({ kind: 'short', videoId: { $in: shortOverrides.map((o) => o.videoId) } }) },
  };
  for (const [name, n] of Object.entries(counts)) {
    logger.info(`import ${name}: source=${n.source} mongo=${n.mongo} ${n.source === n.mongo ? 'OK' : 'MISMATCH'}`, { userId });
  }

  // --- secrets: Google client + Telegram -> .env, refresh token -> oauthTokens (never printed) ---
  const legacyEnvFile = Bun.file(resolve(sourceDir, '.env'));
  const legacy = (await legacyEnvFile.exists()) ? parseEnvFile(await legacyEnvFile.text()) : new Map<string, string>();
  const written = await writeRepoEnv({
    GOOGLE_CLIENT_ID: legacy.get('GOOGLE_CLIENT_ID') ?? '',
    GOOGLE_CLIENT_SECRET: legacy.get('GOOGLE_CLIENT_SECRET') ?? '',
    GOOGLE_REDIRECT_URI: 'http://localhost:3101/oauth/google/callback',
    TELEGRAM_BOT_TOKEN: legacy.get('TELEGRAM_BOT_TOKEN') ?? '',
    TELEGRAM_CHAT_ID: legacy.get('TELEGRAM_CHAT_ID') ?? '',
  });
  logger.info('Wrote keys to this repo .env', { keys: written });

  const refreshToken = legacy.get('GOOGLE_REFRESH_TOKEN') ?? '';
  const clientId = legacy.get('GOOGLE_CLIENT_ID') ?? '';
  const clientSecret = legacy.get('GOOGLE_CLIENT_SECRET') ?? '';
  if (refreshToken && clientId && clientSecret) {
    let scope = '';
    let valid = false;
    try {
      const auth = new googleAuth.OAuth2(clientId, clientSecret, 'http://localhost:3101/oauth/google/callback');
      auth.setCredentials({ refresh_token: refreshToken });
      const { token } = await auth.getAccessToken();
      const info = token ? await auth.getTokenInfo(token) : null;
      scope = (info?.scopes ?? []).join(' ');
      const probe = await youtube({ version: 'v3', auth }).subscriptions.list({ part: ['snippet'], mine: true, maxResults: 1 });
      const canManage = scope.includes('/auth/youtube ') || scope.endsWith('/auth/youtube') || scope.includes('/auth/youtube.force-ssl');
      valid = true;
      logger.info('YouTube refresh token check', { scopes: info?.scopes ?? [], canCreatePlaylistsAndUnsubscribe: canManage, subscriptionsReadable: true, subscriptionCount: probe.data.pageInfo?.totalResults ?? null });
    } catch (err: unknown) {
      logger.warn('YouTube refresh token check failed', { err: err instanceof Error ? err.message : String(err) });
    }
    if (valid) {
      await c.oauthTokens.updateOne({ _id: 'youtube' }, { $set: { refreshToken, scope, updatedAt: now } }, { upsert: true });
      logger.info('Stored YouTube refresh token in oauthTokens', { scope });
    } else {
      logger.warn('The imported refresh token is not usable (expired or revoked), so it was NOT stored. Connect YouTube from the app: POST /v1/subscriptions/connect');
    }
  } else {
    logger.warn('No Google client/refresh token found in the source .env; YouTube must be connected through the app');
  }
} finally {
  sqlite.close();
  await mongo.close();
}
