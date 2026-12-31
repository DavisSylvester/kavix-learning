import { ObjectId } from 'mongodb';
import { Value } from '@sinclair/typebox/value';
import { FeedbackSchema, type Feedback, type Verdict } from '../types/index.mjs';
import type { FeedbackDoc, MongoDatabase } from './mongo.mjs';
import { guard } from './guard.mjs';

export type FeedbackWrite = Omit<FeedbackDoc, '_id' | 'createdAt'>;

/** One verdict per user per video; a new verdict replaces the old one. */
export class FeedbackRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  public async upsert(f: FeedbackWrite, createdAt: Date = new Date()): Promise<Feedback> {
    return guard('feedback.upsert', async () => {
      const c = this.mongo.collections.feedback;
      await c.updateOne(
        { userId: f.userId, videoId: f.videoId },
        { $set: { ...f, createdAt }, $setOnInsert: { _id: new ObjectId() } },
        { upsert: true },
      );
      const doc = await c.findOne({ userId: f.userId, videoId: f.videoId });
      if (!doc) throw new Error('feedback vanished after upsert');
      return this.toDomain(doc);
    });
  }

  /** Inserts only when the user has no verdict on the video yet (used by the star-rating migration). */
  public async insertIfAbsent(f: FeedbackWrite, createdAt: Date): Promise<boolean> {
    return guard('feedback.insertIfAbsent', async () => {
      const res = await this.mongo.collections.feedback.updateOne(
        { userId: f.userId, videoId: f.videoId },
        { $setOnInsert: { ...f, _id: new ObjectId(), createdAt } },
        { upsert: true },
      );
      return res.upsertedCount === 1;
    });
  }

  public async find(userId: string, videoId: string): Promise<Feedback | null> {
    return guard('feedback.find', async () => {
      const doc = await this.mongo.collections.feedback.findOne({ userId, videoId });
      return doc ? this.toDomain(doc) : null;
    });
  }

  public async remove(userId: string, videoId: string): Promise<boolean> {
    return guard('feedback.remove', async () => (await this.mongo.collections.feedback.deleteOne({ userId, videoId })).deletedCount === 1);
  }

  /** The user's verdict (and chips) on each of these videos. */
  public async verdictsFor(userId: string, videoIds: string[]): Promise<Map<string, { verdict: Verdict; reasons: string[] }>> {
    return guard('feedback.verdictsFor', async () => {
      if (videoIds.length === 0) return new Map();
      const docs = await this.mongo.collections.feedback.find({ userId, videoId: { $in: videoIds } }).toArray();
      return new Map(docs.map((d) => [d.videoId, { verdict: d.verdict, reasons: d.reasons }]));
    });
  }

  /** Newest feedback first, for one user in one topic. */
  public async recentForTopic(userId: string, topicId: string, limit: number): Promise<Feedback[]> {
    return guard('feedback.recentForTopic', async () => {
      const docs = await this.mongo.collections.feedback.find({ userId, topicId }).sort({ createdAt: -1 }).limit(limit).toArray();
      return docs.map((d) => this.toDomain(d));
    });
  }

  /** Every video this user has judged (so refined searches don't show them again). */
  public async judgedVideoIds(userId: string): Promise<Set<string>> {
    return guard('feedback.judgedVideoIds', async () => {
      const ids = await this.mongo.collections.feedback.distinct('videoId', { userId });
      return new Set(ids);
    });
  }

  /** Feedback created at or after a time, newest first (any user). */
  public async since(from: Date): Promise<Feedback[]> {
    return guard('feedback.since', async () => {
      const docs = await this.mongo.collections.feedback.find({ createdAt: { $gte: from } }).sort({ createdAt: -1 }).toArray();
      return docs.map((d) => this.toDomain(d));
    });
  }

  public async deleteForVideo(userId: string, videoId: string): Promise<void> {
    await guard('feedback.deleteForVideo', async () => {
      await this.mongo.collections.feedback.deleteMany({ userId, videoId });
    });
  }

  public async deleteForTopic(topicId: string): Promise<void> {
    await guard('feedback.deleteForTopic', async () => {
      await this.mongo.collections.feedback.deleteMany({ topicId });
    });
  }

  private toDomain(doc: FeedbackDoc): Feedback {
    return Value.Parse(FeedbackSchema, {
      id: doc._id.toHexString(),
      userId: doc.userId,
      videoId: doc.videoId,
      topicId: doc.topicId ?? null,
      verdict: doc.verdict,
      reasons: doc.reasons,
      note: doc.note ?? null,
      surface: doc.surface,
      watchedSeconds: doc.watchedSeconds ?? null,
      createdAt: doc.createdAt.toISOString(),
    });
  }
}
