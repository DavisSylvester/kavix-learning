import { ObjectId } from 'mongodb';
import { Value } from '@sinclair/typebox/value';
import { RatingSchema, type Rating } from '../types/index.mjs';
import type { MongoDatabase, RatingDoc } from './mongo.mjs';
import { guard } from './guard.mjs';

export class RatingsRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  public async add(rating: Omit<RatingDoc, '_id' | 'ratedAt'>): Promise<Rating> {
    return guard('ratings.add', async () => {
      const doc: RatingDoc = { _id: new ObjectId(), ...rating, ratedAt: new Date() };
      await this.mongo.collections.ratings.insertOne(doc);
      return this.toDomain(doc);
    });
  }

  public async forVideo(userId: string, videoId: string): Promise<Rating[]> {
    return guard('ratings.forVideo', async () => {
      const docs = await this.mongo.collections.ratings.find({ userId, videoId }).sort({ ratedAt: -1 }).toArray();
      return docs.map((d) => this.toDomain(d));
    });
  }

  public async latestByVideo(userId: string, videoIds: string[]): Promise<Map<string, number>> {
    return guard('ratings.latestByVideo', async () => {
      const rows = await this.mongo.collections.ratings
        .aggregate<{ _id: string; rating: number }>([
          { $match: { userId, videoId: { $in: videoIds } } },
          { $sort: { ratedAt: -1 } },
          { $group: { _id: '$videoId', rating: { $first: '$rating' } } },
        ])
        .toArray();
      return new Map(rows.map((r) => [r._id, r.rating]));
    });
  }

  public async summary(userId: string): Promise<{ total: number; average: number }> {
    return guard('ratings.summary', async () => {
      const [row] = await this.mongo.collections.ratings
        .aggregate<{ total: number; average: number }>([{ $match: { userId } }, { $group: { _id: null, total: { $sum: 1 }, average: { $avg: '$rating' } } }])
        .toArray();
      return { total: row?.total ?? 0, average: row?.average ?? 0 };
    });
  }

  public async deleteForTopic(topicId: string): Promise<void> {
    await guard('ratings.deleteForTopic', async () => {
      await this.mongo.collections.ratings.deleteMany({ topicId });
    });
  }

  public async deleteForVideo(userId: string, videoId: string): Promise<void> {
    await guard('ratings.deleteForVideo', async () => {
      await this.mongo.collections.ratings.deleteMany({ userId, videoId });
    });
  }

  private toDomain(doc: RatingDoc): Rating {
    return Value.Parse(RatingSchema, {
      id: doc._id.toHexString(),
      topicId: doc.topicId ?? null,
      videoId: doc.videoId,
      rating: doc.rating,
      feedback: doc.feedback ?? null,
      userId: doc.userId ?? null,
      ratedAt: doc.ratedAt.toISOString(),
    });
  }
}
