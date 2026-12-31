import type { ITopicUpdate } from '../interfaces/index.mjs';
import { ObjectId, type Filter } from 'mongodb';
import { Value } from '@sinclair/typebox/value';
import { TopicSchema, type Topic, type TopicQuery } from '../types/index.mjs';
import type { MongoDatabase, TopicDoc } from './mongo.mjs';
import { guard } from './guard.mjs';

/**
 * Topics and their search queries (queries are embedded in the topic document).
 * Every topic belongs to one user; the `ownerId` arguments keep one user's calls to their own topics.
 */
export class TopicsRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  /** One user's topics, or every user's when `ownerId` is null (quota accounting, the weekly summary in development). */
  public async list(ownerId: string | null): Promise<Topic[]> {
    return guard('topics.list', async () => {
      const filter: Filter<TopicDoc> = ownerId === null ? {} : { ownerId };
      const docs = await this.mongo.collections.topics.find(filter).sort({ createdAt: 1 }).toArray();
      return docs.map((d) => this.toDomain(d));
    });
  }

  /** Every user's active topics (the daily job runs them all). */
  public async listActive(): Promise<Topic[]> {
    return guard('topics.listActive', async () => {
      const docs = await this.mongo.collections.topics.find({ isActive: true }).sort({ createdAt: 1 }).toArray();
      return docs.map((d) => this.toDomain(d));
    });
  }

  /** Any user's topic. For the worker side, where the job already names the topic. */
  public async findById(id: string): Promise<Topic | null> {
    if (!ObjectId.isValid(id)) return null;
    return guard('topics.findById', async () => {
      const doc = await this.mongo.collections.topics.findOne({ _id: new ObjectId(id) });
      return doc ? this.toDomain(doc) : null;
    });
  }

  /** The topic only if it belongs to `ownerId`; anyone else's topic reads as missing. */
  public async findOwned(id: string, ownerId: string): Promise<Topic | null> {
    if (!ObjectId.isValid(id)) return null;
    return guard('topics.findOwned', async () => {
      const doc = await this.mongo.collections.topics.findOne({ _id: new ObjectId(id), ownerId });
      return doc ? this.toDomain(doc) : null;
    });
  }

  public async findByQueryId(queryId: string, ownerId: string | null = null): Promise<Topic | null> {
    return guard('topics.findByQueryId', async () => {
      const doc = await this.mongo.collections.topics.findOne(ownerId === null ? { 'queries.id': queryId } : { 'queries.id': queryId, ownerId });
      return doc ? this.toDomain(doc) : null;
    });
  }

  public async create(ownerId: string, name: string, slug: string, maxAgeDays: number | null, createdAt: Date = new Date()): Promise<Topic> {
    return guard('topics.create', async () => {
      const doc: TopicDoc = { _id: new ObjectId(), ownerId, name, slug, isActive: true, maxAgeDays, queries: [], createdAt };
      await this.mongo.collections.topics.insertOne(doc);
      return this.toDomain(doc);
    });
  }

  /** Slugs are unique across all users (the digest report file is named after it). */
  public async slugExists(slug: string): Promise<boolean> {
    return guard('topics.slugExists', async () => (await this.mongo.collections.topics.countDocuments({ slug }, { limit: 1 })) > 0);
  }

  public async update(id: string, ownerId: string, updates: ITopicUpdate): Promise<Topic | null> {
    if (!ObjectId.isValid(id)) return null;
    return guard('topics.update', async () => {
      const doc = await this.mongo.collections.topics.findOneAndUpdate(
        { _id: new ObjectId(id), ownerId },
        { $set: updates },
        { returnDocument: 'after' },
      );
      return doc ? this.toDomain(doc) : null;
    });
  }

  public async delete(id: string, ownerId: string): Promise<boolean> {
    if (!ObjectId.isValid(id)) return false;
    return guard('topics.delete', async () => {
      const res = await this.mongo.collections.topics.deleteOne({ _id: new ObjectId(id), ownerId });
      return res.deletedCount === 1;
    });
  }

  public async addQuery(topicId: string, ownerId: string, queryText: string, priority: number): Promise<TopicQuery | null> {
    if (!ObjectId.isValid(topicId)) return null;
    return guard('topics.addQuery', async () => {
      const query: TopicQuery = { id: new ObjectId().toHexString(), queryText, priority, isActive: true };
      const res = await this.mongo.collections.topics.updateOne({ _id: new ObjectId(topicId), ownerId }, { $push: { queries: query } });
      return res.matchedCount === 1 ? query : null;
    });
  }

  /** `ownerId` null = any user's query (an accepted suggestion, already checked against the topic's owner). */
  public async updateQuery(queryId: string, ownerId: string | null, changes: Partial<Omit<TopicQuery, 'id'>>): Promise<TopicQuery | null> {
    return guard('topics.updateQuery', async () => {
      const set: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(changes)) {
        set[`queries.$.${key}`] = value;
      }
      const doc = await this.mongo.collections.topics.findOneAndUpdate(
        ownerId === null ? { 'queries.id': queryId } : { 'queries.id': queryId, ownerId },
        { $set: set },
        { returnDocument: 'after' },
      );
      const query = doc?.queries.find((q) => q.id === queryId);
      return query ?? null;
    });
  }

  public async deleteQuery(queryId: string, ownerId: string): Promise<boolean> {
    return guard('topics.deleteQuery', async () => {
      const res = await this.mongo.collections.topics.updateOne({ 'queries.id': queryId, ownerId }, { $pull: { queries: { id: queryId } } });
      return res.modifiedCount === 1;
    });
  }

  public async count(ownerId: string): Promise<number> {
    return guard('topics.count', async () => this.mongo.collections.topics.countDocuments({ ownerId }));
  }

  private toDomain(doc: TopicDoc): Topic {
    return Value.Parse(TopicSchema, {
      id: doc._id.toHexString(),
      ownerId: doc.ownerId ?? '',
      name: doc.name,
      slug: doc.slug,
      isActive: doc.isActive,
      maxAgeDays: doc.maxAgeDays ?? null,
      queries: [...doc.queries].sort((a, b) => b.priority - a.priority),
      createdAt: doc.createdAt.toISOString(),
    });
  }
}
