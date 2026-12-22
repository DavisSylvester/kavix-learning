/**
 * One-off import of the old SQLite database (data/app.db, Drizzle schema) into MongoDB.
 * Safe to run more than once: topics match on slug, videos on id, runs on id, run videos on run + video.
 *
 *   bun src/scripts/import-sqlite.mts [path/to/app.db]
 */
import { Database } from 'bun:sqlite';
import { ObjectId } from 'mongodb';
import { loadEnv } from '../config/env.mjs';
import { logger } from '../config/logger.mjs';
import { MongoDatabase } from '../repository/mongo.mjs';
import { decodeEntities } from '../youtube/youtube-search.client.mjs';

type TopicRow = { id: number; name: string; slug: string; is_active: number; created_at: string };
type QueryRow = { id: number; topic_id: number; query_text: string; priority: number; is_active: number };
type VideoRow = {
  video_id: string; title: string; channel_id: string | null; channel_title: string | null; published_at: string; url: string;
  description: string | null; thumbnail_url: string | null; first_seen_at: string; is_short: number; default_language: string;
};
type RunRow = {
  id: string; topic_id: number; started_at: string; finished_at: string | null; status: string; discovered_count: number;
  shortlisted_count: number; emailed_count: number; html_path: string | null; last_published_after: string | null;
};
type RunVideoRow = {
  run_id: string; topic_id: number; video_id: string; query_text: string; rule_score: number; llm_score: number; final_score: number;
  reason: string | null; summary: string | null; included_in_email: number; rank_position: number | null;
};
type RatingRow = { topic_id: number; video_id: string; rating: number; feedback: string | null; rated_at: string };
type PrefRow = { topic_id: number; key: string; preference_score: number };

/** SQLite stored "YYYY-MM-DD HH:MM:SS" (UTC) or ISO strings, or the literal default 'CURRENT_TIMESTAMP'. */
function toDate(value: string | null, fallback: Date): Date {
  if (!value || value === 'CURRENT_TIMESTAMP') return fallback;
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? `${value.replace(' ', 'T')}Z` : value;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? fallback : d;
}

const path = process.argv[2] ?? 'data/app.db';
const sqlite = new Database(path, { readonly: true });
const env = loadEnv();
const mongo = new MongoDatabase(env.MONGO_URI, env.MONGO_DB);
await mongo.connect();
const c = mongo.collections;
const now = new Date();

try {
  const topicIds = new Map<number, string>();
  const topics = sqlite.query<TopicRow, []>('SELECT * FROM topics').all();
  const queries = sqlite.query<QueryRow, []>('SELECT * FROM topic_queries').all();
  for (const t of topics) {
    const existing = await c.topics.findOne({ slug: t.slug });
    const _id = existing?._id ?? new ObjectId();
    await c.topics.updateOne(
      { _id },
      {
        $set: {
          name: t.name,
          slug: t.slug,
          isActive: t.is_active === 1,
          queries: queries.filter((q) => q.topic_id === t.id).map((q) => ({
            id: `sqlite-${q.id}`, queryText: q.query_text, priority: q.priority, isActive: q.is_active === 1,
          })),
        },
        $setOnInsert: { maxAgeDays: null, createdAt: toDate(t.created_at, now) },
      },
      { upsert: true },
    );
    topicIds.set(t.id, _id.toHexString());
  }

  const videos = sqlite.query<VideoRow, []>('SELECT * FROM videos').all();
  for (const v of videos) {
    await c.videos.updateOne(
      { _id: v.video_id },
      {
        $set: {
          title: decodeEntities(decodeEntities(v.title)), description: decodeEntities(decodeEntities(v.description ?? '')), channelId: v.channel_id, channelTitle: v.channel_title,
          publishedAt: toDate(v.published_at, now), url: v.url, thumbnailUrl: v.thumbnail_url,
          firstSeenAt: toDate(v.first_seen_at, now), isShort: v.is_short === 1, defaultLanguage: v.default_language ?? '',
        },
        $setOnInsert: { source: 'topic', parentCategory: null, subCategory: null },
      },
      { upsert: true },
    );
  }

  const runs = sqlite.query<RunRow, []>('SELECT * FROM runs').all();
  for (const r of runs) {
    const topicId = topicIds.get(r.topic_id) ?? null;
    const topic = topics.find((t) => t.id === r.topic_id);
    await c.runs.updateOne(
      { _id: r.id },
      {
        $set: {
          source: 'topic', topicId, topicName: topic?.name ?? null, startedAt: toDate(r.started_at, now),
          finishedAt: r.finished_at ? toDate(r.finished_at, now) : null,
          status: r.status === 'success' || r.status === 'failed' ? r.status : 'failed',
          discoveredCount: r.discovered_count, shortlistedCount: r.shortlisted_count, emailedCount: r.emailed_count,
          publishedAfter: r.last_published_after ? toDate(r.last_published_after, now) : null,
          ranker: r.shortlisted_count > 0 ? 'local' : null, rankerNote: 'imported from SQLite', htmlPath: r.html_path, error: null,
        },
      },
      { upsert: true },
    );
  }

  const runVideos = sqlite.query<RunVideoRow, []>('SELECT * FROM run_videos').all();
  for (const rv of runVideos) {
    await c.runVideos.updateOne(
      { runId: rv.run_id, videoId: rv.video_id },
      {
        $set: {
          topicId: topicIds.get(rv.topic_id) ?? null, queryText: rv.query_text, ruleScore: rv.rule_score, llmScore: rv.llm_score,
          finalScore: rv.final_score, reason: rv.reason, summary: rv.summary, tags: [], includedInEmail: rv.included_in_email === 1,
          rankPosition: rv.rank_position,
        },
      },
      { upsert: true },
    );
  }

  const ratings = sqlite.query<RatingRow, []>('SELECT * FROM ratings').all();
  for (const r of ratings) {
    const ratedAt = toDate(r.rated_at, now);
    const topicId = topicIds.get(r.topic_id) ?? null;
    await c.ratings.updateOne(
      { videoId: r.video_id, topicId, ratedAt },
      { $set: { rating: r.rating, feedback: r.feedback, userId: null }, $setOnInsert: { _id: new ObjectId() } },
      { upsert: true },
    );
  }

  const prefs: { kind: 'channel' | 'keyword'; rows: PrefRow[] }[] = [
    { kind: 'channel', rows: sqlite.query<PrefRow, []>('SELECT topic_id, channel_id AS key, preference_score FROM channel_preferences').all() },
    { kind: 'keyword', rows: sqlite.query<PrefRow, []>('SELECT topic_id, keyword AS key, preference_score FROM keyword_preferences').all() },
  ];
  let prefCount = 0;
  for (const { kind, rows } of prefs) {
    for (const p of rows) {
      await c.preferences.updateOne(
        { kind, topicId: topicIds.get(p.topic_id) ?? null, key: p.key },
        { $set: { score: p.preference_score, updatedAt: now } },
        { upsert: true },
      );
      prefCount++;
    }
  }

  const counts = {
    topics: { sqlite: topics.length, mongo: await c.topics.countDocuments({ slug: { $in: topics.map((t) => t.slug) } }) },
    videos: { sqlite: videos.length, mongo: await c.videos.countDocuments({ _id: { $in: videos.map((v) => v.video_id) } }) },
    runs: { sqlite: runs.length, mongo: await c.runs.countDocuments({ _id: { $in: runs.map((r) => r.id) } }) },
    runVideos: { sqlite: runVideos.length, mongo: await c.runVideos.countDocuments({ runId: { $in: runs.map((r) => r.id) } }) },
    ratings: { sqlite: ratings.length },
    preferences: { sqlite: prefCount },
  };
  logger.info('SQLite import finished', { counts });
  process.stdout.write(`${JSON.stringify(counts, null, 2)}\n`);
} finally {
  sqlite.close();
  await mongo.close();
}
