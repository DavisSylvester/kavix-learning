/**
 * The move to one feed per user: `migrate-owners` gives the admin everything stored before users had owners,
 * only when asked (--apply), only once, and swaps the shared unique indexes for per-user ones.
 * Runs the real script against an in-memory MongoDB.
 */
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { join } from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, ObjectId, type Collection, type Db } from 'mongodb';

const OWNER = 'google-oauth2|owner';
const SCRIPT = join(import.meta.dir, '..', 'scripts', 'migrate-owners.mts');

let mongod: MongoMemoryServer;
let client: MongoClient;
let db: Db;
const tokens = (): Collection<{ _id: string; refreshToken?: string; scope?: string; updatedAt?: Date; userId?: string }> => db.collection('oauthTokens');

async function runScript(...args: string[]): Promise<number> {
  const proc = Bun.spawn(['bun', SCRIPT, ...args], {
    env: { ...process.env, NODE_ENV: 'test', MONGO_URI: mongod.getUri(), MONGO_DB: 'migrate', OWNER_SUB: `${OWNER},google-oauth2|phone`, LOG_LEVEL: 'error' },
    stdout: 'ignore',
    stderr: 'ignore',
  });
  return proc.exited;
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  client = new MongoClient(mongod.getUri());
  await client.connect();
  db = client.db('migrate');
  // The data as the single-user version stored it, with its shared unique indexes.
  await db.collection('topics').insertOne({ _id: new ObjectId(), name: 'Old', slug: 'old', isActive: true, maxAgeDays: null, queries: [], createdAt: new Date() });
  await db.collection<{ _id: string; [key: string]: unknown }>('runs').insertOne({ _id: 'run-1', source: 'topic', topicId: 't', status: 'success', startedAt: new Date() });
  await db.collection('runVideos').insertOne({ runId: 'run-1', topicId: 't', videoId: 'v1' });
  await db.collection('blocks').createIndex({ type: 1, id: 1 }, { unique: true });
  await db.collection('blocks').insertOne({ type: 'video', id: 'v9', title: null, createdAt: new Date() });
  await db.collection('preferences').createIndex({ kind: 1, topicId: 1, key: 1 }, { unique: true });
  await db.collection('preferences').insertOne({ kind: 'channel', topicId: null, key: 'c1', score: 0.2, updatedAt: new Date() });
  await db.collection('overrides').createIndex({ kind: 1, videoId: 1 }, { unique: true });
  await db.collection('overrides').insertOne({ kind: 'short', videoId: 'v2', createdAt: new Date() });
  await tokens().insertOne({ _id: 'youtube', refreshToken: 'r', scope: 's', updatedAt: new Date() });
  // Already owned by someone else: must stay theirs.
  await db.collection('topics').insertOne({ _id: new ObjectId(), ownerId: 'auth0|alice', name: 'Alice', slug: 'alice', isActive: true, maxAgeDays: null, queries: [], createdAt: new Date() });
}, 120000);
afterAll(async () => {
  await client.close();
  await mongod.stop();
});

describe('migrate-owners', () => {
  it('changes nothing without --apply', async () => {
    expect(await runScript()).toBe(0);
    expect(await db.collection('topics').countDocuments({ ownerId: OWNER })).toBe(0);
    expect(await tokens().countDocuments({ _id: `youtube:${OWNER}` })).toBe(0);
  });

  it('gives the admin every unowned document, copies the YouTube token and swaps the indexes', async () => {
    expect(await runScript('--apply')).toBe(0);
    expect(await db.collection('topics').countDocuments({ ownerId: OWNER })).toBe(1);
    expect(await db.collection('topics').countDocuments({ ownerId: 'auth0|alice' })).toBe(1);
    for (const name of ['runs', 'runVideos']) expect(await db.collection(name).countDocuments({ ownerId: OWNER })).toBe(1);
    for (const name of ['blocks', 'preferences', 'overrides']) expect(await db.collection(name).countDocuments({ userId: OWNER })).toBe(1);
    expect(await tokens().findOne({ _id: `youtube:${OWNER}` })).toMatchObject({ refreshToken: 'r', userId: OWNER });
    // The old token stays until the new code is live.
    expect(await tokens().countDocuments({ _id: 'youtube' })).toBe(1);

    expect(await db.collection('blocks').indexExists('type_1_id_1')).toBe(false);
    expect(await db.collection('blocks').indexExists('userId_1_type_1_id_1')).toBe(true);
    expect(await db.collection('preferences').indexExists('kind_1_topicId_1_key_1')).toBe(false);
    expect(await db.collection('overrides').indexExists('kind_1_videoId_1')).toBe(false);
    // Another user may now block the same video.
    await db.collection('blocks').insertOne({ userId: 'auth0|alice', type: 'video', id: 'v9', title: null, createdAt: new Date() });
  });

  it('is safe to run again, and drops the legacy token when asked', async () => {
    expect(await runScript('--apply', '--drop-legacy-token')).toBe(0);
    expect(await db.collection('topics').countDocuments({ ownerId: OWNER })).toBe(1);
    expect(await db.collection('blocks').countDocuments({ userId: OWNER })).toBe(1);
    expect(await tokens().countDocuments({ _id: 'youtube' })).toBe(0);
    expect(await tokens().countDocuments({ _id: `youtube:${OWNER}` })).toBe(1);
  });
});
