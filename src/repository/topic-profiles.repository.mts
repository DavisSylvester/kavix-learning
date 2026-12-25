import { Value } from '@sinclair/typebox/value';
import { TopicProfileSchema, type TopicProfile } from '../types/index.mjs';
import type { MongoDatabase, TopicProfileDoc } from './mongo.mjs';
import { guard } from './guard.mjs';

const idOf = (userId: string, topicId: string): string => `${userId}|${topicId}`;

/** Per-user, per-topic taste profiles (written by the tuner) and the tuning bookkeeping. */
export class TopicProfilesRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  public async get(userId: string, topicId: string): Promise<TopicProfile | null> {
    return guard('topicProfiles.get', async () => {
      const doc = await this.mongo.collections.topicProfiles.findOne({ _id: idOf(userId, topicId) });
      return doc ? this.toDomain(doc) : null;
    });
  }

  /** Marks a new verdict: bumps the generation and pushes the due time out. Returns the new generation. */
  public async bump(userId: string, topicId: string, dueAt: Date, isDislike: boolean): Promise<{ generation: number; dislikesSinceReview: number }> {
    return guard('topicProfiles.bump', async () => {
      const doc = await this.mongo.collections.topicProfiles.findOneAndUpdate(
        { _id: idOf(userId, topicId) },
        {
          $inc: { generation: 1, dislikesSinceReview: isDislike ? 1 : 0 },
          $set: { dueAt },
          $setOnInsert: { userId, topicId, wants: [], avoids: [], version: 0, updatedAt: null, lastReviewAt: null },
        },
        { upsert: true, returnDocument: 'after' },
      );
      return { generation: doc?.generation ?? 1, dislikesSinceReview: doc?.dislikesSinceReview ?? 0 };
    });
  }

  public async state(userId: string, topicId: string): Promise<{ generation: number; dueAt: Date | null; dislikesSinceReview: number } | null> {
    return guard('topicProfiles.state', async () => {
      const doc = await this.mongo.collections.topicProfiles.findOne({ _id: idOf(userId, topicId) });
      return doc ? { generation: doc.generation, dueAt: doc.dueAt ?? null, dislikesSinceReview: doc.dislikesSinceReview ?? 0 } : null;
    });
  }

  public async saveProfile(userId: string, topicId: string, wants: string[], avoids: string[]): Promise<void> {
    await guard('topicProfiles.saveProfile', async () => {
      await this.mongo.collections.topicProfiles.updateOne(
        { _id: idOf(userId, topicId) },
        {
          $set: { wants, avoids, updatedAt: new Date() },
          $inc: { version: 1 },
          $setOnInsert: { userId, topicId, generation: 0, dueAt: null, dislikesSinceReview: 0, lastReviewAt: null },
        },
        { upsert: true },
      );
    });
  }

  /** The user looked at the topic's tuning: the "tune this topic?" counter starts again. */
  public async markReviewed(userId: string, topicId: string): Promise<void> {
    await guard('topicProfiles.markReviewed', async () => {
      await this.mongo.collections.topicProfiles.updateOne(
        { _id: idOf(userId, topicId) },
        {
          $set: { dislikesSinceReview: 0, lastReviewAt: new Date() },
          $setOnInsert: { userId, topicId, wants: [], avoids: [], version: 0, updatedAt: null, generation: 0, dueAt: null },
        },
        { upsert: true },
      );
    });
  }

  public async listForUser(userId: string): Promise<TopicProfile[]> {
    return guard('topicProfiles.listForUser', async () => {
      const docs = await this.mongo.collections.topicProfiles.find({ userId, version: { $gt: 0 } }).toArray();
      return docs.map((d) => this.toDomain(d));
    });
  }

  public async deleteForTopic(topicId: string): Promise<void> {
    await guard('topicProfiles.deleteForTopic', async () => {
      await this.mongo.collections.topicProfiles.deleteMany({ topicId });
    });
  }

  private toDomain(doc: TopicProfileDoc): TopicProfile {
    return Value.Parse(TopicProfileSchema, {
      userId: doc.userId,
      topicId: doc.topicId,
      wants: doc.wants ?? [],
      avoids: doc.avoids ?? [],
      version: doc.version ?? 0,
      updatedAt: doc.updatedAt ? doc.updatedAt.toISOString() : null,
    });
  }
}
