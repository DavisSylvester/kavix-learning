/**
 * One-off, repeatable conversion of the 1-5 star ratings into thumbs feedback (the stars are being replaced).
 * The newest rating per user and video wins; 4-5 becomes a like, 1-2 a dislike, 3 nothing. Ratings with no
 * user (digest-email links, the imported yt-sub-digest history) belong to the owner: OWNER_SUB, or the first argument.
 * Existing feedback is never overwritten, so running it twice changes nothing. The ratings stay as history.
 *
 *   bun src/scripts/migrate-ratings-to-feedback.mts [ownerSub]
 */
import { loadEnv } from '../config/env.mjs';
import { logger } from '../config/logger.mjs';
import { MongoDatabase } from '../repository/mongo.mjs';
import { FeedbackRepository } from '../repository/feedback.repository.mjs';
import { ratingToVerdict } from './ratings-to-feedback.mjs';

const env = loadEnv();
const ownerSub: string = process.argv[2] ?? env.OWNER_SUB;
const mongo = new MongoDatabase(env.MONGO_URI, env.MONGO_DB);
await mongo.connect();
const feedback = new FeedbackRepository(mongo);

const rows = await mongo.collections.ratings.find().sort({ ratedAt: -1 }).toArray();
const done = new Set<string>();
let created = 0;
let skipped = 0;
for (const r of rows) {
  const userId = r.userId ?? (ownerSub || null);
  const verdict = ratingToVerdict(r.rating);
  const key = `${userId ?? ''}|${r.videoId}`;
  if (!userId || !verdict || done.has(key)) {
    skipped++;
    continue;
  }
  done.add(key);
  const inserted = await feedback.insertIfAbsent(
    { userId, videoId: r.videoId, topicId: r.topicId ?? null, verdict, reasons: [], note: r.feedback ?? null, surface: 'web', watchedSeconds: null },
    r.ratedAt,
  );
  if (inserted) created++;
  else skipped++;
}
logger.info('Ratings converted to feedback', { ratings: rows.length, created, skipped, ownerSubSet: Boolean(ownerSub) });
await mongo.close();
