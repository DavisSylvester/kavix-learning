/**
 * One-off, repeatable move to one feed per user. Everything stored before users had their own feeds belongs to
 * the admin: topics, runs and run videos get `ownerId`, blocks, learned preferences and category/Short
 * corrections get `userId`, and the YouTube connection (`_id: 'youtube'`) is copied to `youtube:<admin>`.
 * Only documents without an owner are touched, so running it twice changes nothing.
 *
 * Without --apply it only counts what it would change. With --apply it also replaces the old shared unique
 * indexes (blocks, preferences, overrides) with per-user ones. --drop-legacy-token deletes the old `youtube`
 * token once the new code is deployed (the old code still reads it).
 *
 *   bun src/scripts/migrate-owners.mts [--apply] [--drop-legacy-token] [ownerSub]
 *
 * ownerSub defaults to the first entry of OWNER_SUB.
 */
import { MongoClient, type Document, type Filter } from 'mongodb';
import { loadEnv } from '../config/env.mjs';
import { logger } from '../config/logger.mjs';
import { MongoDatabase } from '../repository/mongo.mjs';

const args: string[] = process.argv.slice(2);
const apply: boolean = args.includes('--apply');
const dropLegacyToken: boolean = args.includes('--drop-legacy-token');
const env = loadEnv();
const ownerSub: string = args.find((a) => !a.startsWith('--')) ?? env.OWNER_SUB.split(',')[0]?.trim() ?? '';
if (!ownerSub) {
  logger.error('No owner: set OWNER_SUB or pass the admin\'s Auth0 subject');
  process.exit(1);
}

const missing = (field: string): Filter<Document> => ({ $or: [{ [field]: { $exists: false } }, { [field]: null }, { [field]: '' }] });
const plan: { collection: string; field: string }[] = [
  { collection: 'topics', field: 'ownerId' },
  { collection: 'runs', field: 'ownerId' },
  { collection: 'runVideos', field: 'ownerId' },
  { collection: 'blocks', field: 'userId' },
  { collection: 'preferences', field: 'userId' },
  { collection: 'overrides', field: 'userId' },
];

const client = new MongoClient(env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
await client.connect();
try {
  const db = client.db(env.MONGO_DB);
  const result: Record<string, number> = {};
  for (const { collection, field } of plan) {
    const c = db.collection(collection);
    result[collection] = apply
      ? (await c.updateMany(missing(field), { $set: { [field]: ownerSub } })).modifiedCount
      : await c.countDocuments(missing(field));
  }

  const tokens = db.collection<{ _id: string; refreshToken: string; scope: string; updatedAt: Date; userId?: string }>('oauthTokens');
  const legacy = await tokens.findOne({ _id: 'youtube' });
  const target = `youtube:${ownerSub}`;
  const hasTarget = (await tokens.countDocuments({ _id: target })) > 0;
  let token: string = legacy ? (hasTarget ? 'already copied' : 'to copy') : 'no legacy token';
  if (apply && legacy && !hasTarget) {
    await tokens.insertOne({ _id: target, userId: ownerSub, refreshToken: legacy.refreshToken, scope: legacy.scope, updatedAt: legacy.updatedAt });
    token = 'copied';
  }
  if (apply && legacy && dropLegacyToken) {
    await tokens.deleteOne({ _id: 'youtube' });
    token = `${token}, legacy deleted`;
  }

  logger.info(apply ? 'Owners assigned' : 'Dry run: documents without an owner (pass --apply to change them)', { owner: ownerSub, ...result, youtubeToken: token });
} finally {
  await client.close();
}

if (apply) {
  // Connecting runs the index set-up: drops the old shared unique indexes, creates the per-user ones.
  const mongo = new MongoDatabase(env.MONGO_URI, env.MONGO_DB);
  await mongo.connect();
  await mongo.close();
  logger.info('Per-user indexes in place');
}
