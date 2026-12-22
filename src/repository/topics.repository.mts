import type { ITopicUpdate } from '../interfaces/index.mjs';
import { ObjectId } from 'mongodb';
import { Value } from '@sinclair/typebox/value';
import { TopicSchema, type Topic, type TopicQuery } from '../types/index.mjs';
import type { MongoDatabase, TopicDoc } from './mongo.mjs';
import { guard } from './guard.mjs';

/** Topics and their search queries (queries are embedded in the topic document). */
export class TopicsRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  public async list(): Promise<Topic[]> {
    return guard('topics.list', async () => {
      const docs = await this.mongo.collections.topics.find().sort({ createdAt: 1 }).toArray();
      return docs.map((d) => this.toDomain(d));
    });
  }

  public async listActive(): Promise<Topic[]> {
    return guard('topics.listActive', async () => {
      const docs = await this.mongo.collections.topics.find({ isActive: true }).sort({ createdAt: 1 }).toArray();
      return docs.map((d) => this.toDomain(d));
    });
  }

  public async findById(id: string): Promise<Topic | null> {
    if (!ObjectId.isValid(id)) return null;
    return guard('topics.findById', async () => {
      const doc = await this.mongo.collections.topics.findOne({ _id: new ObjectId(id) });
      return doc ? this.toDomain(doc) : null;
    });
  }

  public async findByQueryId(queryId: string): Promise<Topic | null> {
    return guard('topics.findByQueryId', async () => {
      const doc = await this.mongo.collections.topics.findOne({ 'queries.id': queryId });
      return doc ? this.toDomain(doc) : null;
    });
  }

  public async create(name: string, slug: string, maxAgeDays: number | null, createdAt: Date = new Date()): Promise<Topic> {
    return guard('topics.create', async () => {
      const doc: TopicDoc = { _id: new ObjectId(), name, slug, isActive: true, maxAgeDays, queries: [], createdAt };
      await this.mongo.collections.topics.insertOne(doc);
      return this.toDomain(doc);
    });
  }

  public async slugExists(slug: string): Promise<boolean> {
    return guard('topics.slugExists', async () => (await this.mongo.collections.topics.countDocuments({ slug }, { limit: 1 })) > 0);
  }

  public async update(id: string, updates: ITopicUpdate): Promise<Topic | null> {
    if (!ObjectId.isValid(id)) return null;
    return guard('topics.update', async () => {
      const doc = await this.mongo.collections.topics.findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: updates },
        { returnDocument: 'after' },
      );
      return doc ? this.toDomain(doc) : null;
    });
  }

  public async delete(id: string): Promise<boolean> {
    if (!ObjectId.isValid(id)) return false;
    return guard('topics.delete', async () => {
      const res = await this.mongo.collections.topics.deleteOne({ _id: new ObjectId(id) });
      return res.deletedCount === 1;
    });
  }

  public async addQuery(topicId: string, queryText: string, priority: number): Promise<TopicQuery | null> {
    if (!ObjectId.isValid(topicId)) return null;
    return guard('topics.addQuery', async () => {
      const query: TopicQuery = { id: new ObjectId().toHexString(), queryText, priority, isActive: true };
      const res = await this.mongo.collections.topics.updateOne({ _id: new ObjectId(topicId) }, { $push: { queries: query } });
      return res.matchedCount === 1 ? query : null;
    });
  }

  public async updateQuery(queryId: string, changes: Partial<Omit<TopicQuery, 'id'>>): Promise<TopicQuery | null> {
    return guard('topics.updateQuery', async () => {
      const set: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(changes)) {
        set[`queries.$.${key}`] = value;
      }
      const doc = await this.mongo.collections.topics.findOneAndUpdate(
        { 'queries.id': queryId },
        { $set: set },
        { returnDocument: 'after' },
      );
      const query = doc?.queries.find((q) => q.id === queryId);
      return query ?? null;
    });
  }

  public async deleteQuery(queryId: string): Promise<boolean> {
    return guard('topics.deleteQuery', async () => {
      const res = await this.mongo.collections.topics.updateOne({ 'queries.id': queryId }, { $pull: { queries: { id: queryId } } });
      return res.modifiedCount === 1;
    });
  }

  public async count(): Promise<number> {
    return guard('topics.count', async () => this.mongo.collections.topics.countDocuments());
  }

  private toDomain(doc: TopicDoc): Topic {
    return Value.Parse(TopicSchema, {
      id: doc._id.toHexString(),
      name: doc.name,
      slug: doc.slug,
      isActive: doc.isActive,
      maxAgeDays: doc.maxAgeDays ?? null,
      queries: [...doc.queries].sort((a, b) => b.priority - a.priority),
      createdAt: doc.createdAt.toISOString(),
    });
  }
}
