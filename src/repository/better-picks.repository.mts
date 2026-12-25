import type { BetterPickDoc, MongoDatabase } from './mongo.mjs';
import { guard } from './guard.mjs';

export type BetterPickWrite = Omit<BetterPickDoc, '_id' | 'createdAt' | 'dismissedAt'>;

/** Refined-search results per user and topic. A video appears at most once per user and topic. */
export class BetterPicksRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  public async add(p: BetterPickWrite): Promise<void> {
    await guard('betterPicks.add', async () => {
      await this.mongo.collections.betterPicks.updateOne(
        { userId: p.userId, topicId: p.topicId, videoId: p.videoId },
        { $setOnInsert: { ...p, createdAt: new Date(), dismissedAt: null } },
        { upsert: true },
      );
    });
  }

  /** Not dismissed, newest first. */
  public async list(userId: string, topicId: string, limit: number): Promise<BetterPickDoc[]> {
    return guard('betterPicks.list', async () =>
      this.mongo.collections.betterPicks.find({ userId, topicId, dismissedAt: null }).sort({ createdAt: -1, score: -1 }).limit(limit).toArray());
  }

  /** Every video already offered to this user in this topic (dismissed or not). */
  public async offeredIds(userId: string, topicId: string): Promise<Set<string>> {
    return guard('betterPicks.offeredIds', async () => new Set(await this.mongo.collections.betterPicks.distinct('videoId', { userId, topicId })));
  }

  public async dismiss(userId: string, topicId: string, videoId: string): Promise<boolean> {
    return guard('betterPicks.dismiss', async () => {
      const res = await this.mongo.collections.betterPicks.updateOne({ userId, topicId, videoId, dismissedAt: null }, { $set: { dismissedAt: new Date() } });
      return res.modifiedCount === 1;
    });
  }

  /** One user's picks created at or after a time, per topic. */
  public async countSinceByTopic(userId: string, from: Date): Promise<Map<string, number>> {
    return guard('betterPicks.countSinceByTopic', async () => {
      const rows = await this.mongo.collections.betterPicks
        .aggregate<{ _id: string; n: number }>([{ $match: { userId, createdAt: { $gte: from } } }, { $group: { _id: '$topicId', n: { $sum: 1 } } }])
        .toArray();
      return new Map(rows.map((r) => [r._id, r.n]));
    });
  }

  public async deleteForTopic(topicId: string): Promise<void> {
    await guard('betterPicks.deleteForTopic', async () => {
      await this.mongo.collections.betterPicks.deleteMany({ topicId });
    });
  }
}
