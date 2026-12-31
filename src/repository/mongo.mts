import { MongoClient, type Collection, type Db, type ObjectId } from 'mongodb';
import { logger } from '../config/logger.mjs';

/** Stored document shapes. Repositories convert these to the domain types in `types/`. */
export type TopicQueryDoc = { id: string; queryText: string; priority: number; isActive: boolean };
export type TopicDoc = {
  _id: ObjectId;
  /** Auth0 subject of the user the topic belongs to. Each user has their own topics. */
  ownerId: string;
  name: string;
  slug: string;
  isActive: boolean;
  maxAgeDays: number | null;
  queries: TopicQueryDoc[];
  createdAt: Date;
};
export type VideoDoc = {
  _id: string;
  title: string;
  description: string;
  channelId: string | null;
  channelTitle: string | null;
  publishedAt: Date;
  url: string;
  thumbnailUrl: string | null;
  firstSeenAt: Date;
  isShort: boolean;
  defaultLanguage: string;
  source: 'topic' | 'subscription';
  parentCategory: string | null;
  subCategory: string | null;
  /** Missing on videos stored before durations were recorded. */
  durationSeconds?: number | null;
};
export type RunDoc = {
  _id: string;
  /** The user the run belongs to (the topic's owner, or the user whose subscriptions were read). */
  ownerId: string;
  source: 'topic' | 'subscription';
  topicId: string | null;
  topicName: string | null;
  startedAt: Date;
  finishedAt: Date | null;
  status: 'running' | 'success' | 'failed';
  discoveredCount: number;
  shortlistedCount: number;
  emailedCount: number;
  publishedAfter: Date | null;
  ranker: 'local' | 'claude' | null;
  rankerNote: string | null;
  htmlPath: string | null;
  error: string | null;
};
export type RunVideoDoc = {
  _id?: ObjectId;
  runId: string;
  /** Copied from the run, so a user's videos can be found without joining runs. */
  ownerId: string;
  topicId: string | null;
  videoId: string;
  queryText: string;
  ruleScore: number;
  llmScore: number;
  finalScore: number;
  reason: string | null;
  summary: string | null;
  tags: string[];
  includedInEmail: boolean;
  rankPosition: number | null;
};
export type RatingDoc = {
  _id: ObjectId;
  topicId: string | null;
  videoId: string;
  rating: number;
  feedback: string | null;
  userId: string | null;
  ratedAt: Date;
};
export type QueueDoc = {
  _id: ObjectId;
  userId: string;
  videoId: string;
  title: string;
  channelTitle: string | null;
  thumbnailUrl: string | null;
  position: number;
  addedAt: Date;
};
export type PreferenceDoc = {
  _id?: ObjectId;
  userId: string;
  kind: 'channel' | 'keyword' | 'category';
  topicId: string | null;
  key: string;
  score: number;
  updatedAt: Date;
};
/** Generic collections the subscription / curation features use (block lists, overrides, OAuth tokens). */
export type BlockDoc = { _id?: ObjectId; userId: string; type: 'video' | 'channel'; id: string; title: string | null; createdAt: Date };
export type OverrideDoc = {
  _id?: ObjectId;
  userId: string;
  kind: 'category' | 'short';
  videoId: string;
  channelId: string | null;
  channelTitle: string | null;
  title: string | null;
  parentCategory: string | null;
  subCategory: string | null;
  isShort: boolean | null;
  createdAt: Date;
};
export type FeedbackDoc = {
  _id: ObjectId;
  userId: string;
  videoId: string;
  topicId: string | null;
  verdict: 'up' | 'down';
  reasons: string[];
  note: string | null;
  surface: 'mobile' | 'web' | 'player' | 'email';
  watchedSeconds: number | null;
  createdAt: Date;
};
/** One learned rule for one user. `scope` is `global` or a topic id. */
export type TasteRuleDoc = {
  _id?: ObjectId;
  userId: string;
  scope: string;
  kind: 'channel' | 'channel_block' | 'seen' | 'pattern' | 'duration_cap';
  key: string;
  weight: number;
  value: number | null;
  sourceVideoId: string | null;
  updatedAt: Date;
};
/** One user's taste profile for one topic, plus the tuning bookkeeping (debounce, tune prompt). `_id` = `userId|topicId`. */
export type TopicProfileDoc = {
  _id: string;
  userId: string;
  topicId: string;
  wants: string[];
  avoids: string[];
  version: number;
  updatedAt: Date | null;
  /** Bumped by each verdict; a scheduled tune runs only if it is still the latest. */
  generation: number;
  dueAt: Date | null;
  dislikesSinceReview: number;
  lastReviewAt: Date | null;
};
/** YouTube Data API units used by the API-key client on one Pacific-time day (the quota resets at midnight PT). */
export type QuotaLedgerDoc = { _id: string; used: number; refines: number; updatedAt: Date };
/** A video found by a refined search, shown in the topic's "Better picks" section. */
export type BetterPickDoc = {
  _id?: ObjectId;
  userId: string;
  topicId: string;
  videoId: string;
  refineId: string;
  query: string;
  becauseOfVideoId: string | null;
  score: number;
  summary: string | null;
  reason: string | null;
  createdAt: Date;
  dismissedAt: Date | null;
};
/** A proposed change to a topic's saved queries, waiting for the owner. */
export type QuerySuggestionDoc = {
  _id: ObjectId;
  topicId: string;
  /** The user whose feedback led to it. */
  userId: string;
  action: 'add' | 'replace' | 'deactivate' | 'add_exclusion';
  queryId: string | null;
  /** The query text when the suggestion was made (null for add). */
  before: string | null;
  after: string | null;
  rationale: string;
  evidenceVideoIds: string[];
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: Date;
  decidedAt: Date | null;
  decidedBy: string | null;
};
/** A phone registered for push notifications. `_id` = the FCM registration token. */
export type DeviceDoc = { _id: string; userId: string; platform: 'android' | 'ios' | 'web'; updatedAt: Date };
/** `_id` = `youtube:<userId>`: each user connects their own YouTube account. */
export type OAuthTokenDoc = { _id: string; userId?: string; refreshToken: string; scope: string; updatedAt: Date };
/** Someone the admin invited. `_id` = the lower-cased email. */
export type InviteDoc = {
  _id: string;
  email: string;
  name: string | null;
  /** `google` = signs in with Google (the Auth0 Action admits the email); `password` = an Auth0 database user was created. */
  method: 'google' | 'password';
  status: 'active' | 'revoked';
  invitedBy: string;
  invitedAt: Date;
  /** Auth0 user id, once known (created for password invites, recorded at first sign-in for Google). */
  auth0UserId: string | null;
  lastSeenAt: Date | null;
  revokedAt: Date | null;
};

/** A Google sign-in the Auth0 Action refused (not invited). `_id` = the lower-cased email. */
export type AccessRequestDoc = {
  _id: string;
  email: string;
  attempts: number;
  firstAt: Date;
  lastAt: Date;
  /** Set when the admin dismissed it; a new attempt brings it back. */
  dismissedAt: Date | null;
};

export type Collections = {
  topics: Collection<TopicDoc>;
  videos: Collection<VideoDoc>;
  runs: Collection<RunDoc>;
  runVideos: Collection<RunVideoDoc>;
  ratings: Collection<RatingDoc>;
  queue: Collection<QueueDoc>;
  preferences: Collection<PreferenceDoc>;
  blocks: Collection<BlockDoc>;
  overrides: Collection<OverrideDoc>;
  oauthTokens: Collection<OAuthTokenDoc>;
  feedback: Collection<FeedbackDoc>;
  tasteRules: Collection<TasteRuleDoc>;
  topicProfiles: Collection<TopicProfileDoc>;
  quotaLedger: Collection<QuotaLedgerDoc>;
  betterPicks: Collection<BetterPickDoc>;
  querySuggestions: Collection<QuerySuggestionDoc>;
  devices: Collection<DeviceDoc>;
  invites: Collection<InviteDoc>;
  accessRequests: Collection<AccessRequestDoc>;
};

/** Owns the Mongo connection. Created once in the composition root and shared through DI. */
export class MongoDatabase {

  private readonly client: MongoClient;
  private db: Db | null = null;

  public constructor(
    private readonly uri: string,
    private readonly dbName: string,
  ) {
    this.client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  }

  public async connect(): Promise<void> {
    if (this.db) return;
    await this.client.connect();
    this.db = this.client.db(this.dbName);
    await this.ensureIndexes();
    logger.info('MongoDB connected', { db: this.dbName });
  }

  public get collections(): Collections {
    const db = this.requireDb();
    return {
      topics: db.collection<TopicDoc>('topics'),
      videos: db.collection<VideoDoc>('videos'),
      runs: db.collection<RunDoc>('runs'),
      runVideos: db.collection<RunVideoDoc>('runVideos'),
      ratings: db.collection<RatingDoc>('ratings'),
      queue: db.collection<QueueDoc>('queue'),
      preferences: db.collection<PreferenceDoc>('preferences'),
      blocks: db.collection<BlockDoc>('blocks'),
      overrides: db.collection<OverrideDoc>('overrides'),
      oauthTokens: db.collection<OAuthTokenDoc>('oauthTokens'),
      feedback: db.collection<FeedbackDoc>('feedback'),
      tasteRules: db.collection<TasteRuleDoc>('taste_rules'),
      topicProfiles: db.collection<TopicProfileDoc>('topic_profiles'),
      quotaLedger: db.collection<QuotaLedgerDoc>('quota_ledger'),
      betterPicks: db.collection<BetterPickDoc>('better_picks'),
      querySuggestions: db.collection<QuerySuggestionDoc>('query_suggestions'),
      devices: db.collection<DeviceDoc>('devices'),
      invites: db.collection<InviteDoc>('invites'),
      accessRequests: db.collection<AccessRequestDoc>('access_requests'),
    };
  }

  public async ping(): Promise<boolean> {
    try {
      const res = await this.requireDb().command({ ping: 1 });
      return res['ok'] === 1;
    } catch {
      return false;
    }
  }

  public async close(): Promise<void> {
    await this.client.close();
    this.db = null;
  }

  private requireDb(): Db {
    if (!this.db) throw new Error('MongoDatabase.connect() has not been called');
    return this.db;
  }

  private async ensureIndexes(): Promise<void> {
    const c = this.collections;
    await this.dropLegacyIndexes();
    await Promise.all([
      c.topics.createIndex({ ownerId: 1, createdAt: 1 }),
      c.runs.createIndex({ ownerId: 1, startedAt: -1 }),
      c.runVideos.createIndex({ ownerId: 1, videoId: 1 }),
      c.topics.createIndex({ slug: 1 }, { unique: true }),
      c.videos.createIndex({ publishedAt: -1 }),
      c.videos.createIndex({ firstSeenAt: -1 }),
      c.videos.createIndex({ channelId: 1 }),
      c.runs.createIndex({ startedAt: -1 }),
      c.runs.createIndex({ topicId: 1, status: 1, finishedAt: -1 }),
      c.runVideos.createIndex({ runId: 1, videoId: 1 }, { unique: true }),
      c.runVideos.createIndex({ topicId: 1, videoId: 1 }),
      c.ratings.createIndex({ videoId: 1 }),
      c.queue.createIndex({ userId: 1, videoId: 1 }, { unique: true }),
      c.queue.createIndex({ userId: 1, position: 1 }),
      c.preferences.createIndex({ userId: 1, kind: 1, topicId: 1, key: 1 }, { unique: true }),
      c.blocks.createIndex({ userId: 1, type: 1, id: 1 }, { unique: true }),
      c.overrides.createIndex({ userId: 1, kind: 1, videoId: 1 }, { unique: true }),
      c.feedback.createIndex({ userId: 1, videoId: 1 }, { unique: true }),
      c.feedback.createIndex({ userId: 1, topicId: 1, createdAt: -1 }),
      c.feedback.createIndex({ topicId: 1, createdAt: -1 }),
      c.tasteRules.createIndex({ userId: 1, scope: 1, kind: 1, key: 1 }, { unique: true }),
      c.topicProfiles.createIndex({ topicId: 1 }),
      c.betterPicks.createIndex({ userId: 1, topicId: 1, videoId: 1 }, { unique: true }),
      c.betterPicks.createIndex({ userId: 1, topicId: 1, createdAt: -1 }),
      c.querySuggestions.createIndex({ topicId: 1, status: 1, createdAt: -1 }),
      c.devices.createIndex({ userId: 1 }),
      c.invites.createIndex({ auth0UserId: 1 }),
      c.accessRequests.createIndex({ dismissedAt: 1, lastAt: -1 }),
    ]);
  }

  /** Unique indexes from before each user had their own data; they would stop two users blocking the same video. */
  private async dropLegacyIndexes(): Promise<void> {
    const c = this.collections;
    const legacy: { collection: Collection<BlockDoc> | Collection<PreferenceDoc> | Collection<OverrideDoc>; name: string }[] = [
      { collection: c.blocks, name: 'type_1_id_1' },
      { collection: c.preferences, name: 'kind_1_topicId_1_key_1' },
      { collection: c.overrides, name: 'kind_1_videoId_1' },
    ];
    for (const { collection, name } of legacy) {
      try {
        if ((await collection.indexExists(name))) await collection.dropIndex(name);
      } catch {
        // The collection does not exist yet: nothing to drop.
      }
    }
  }
}
