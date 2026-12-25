import { ObjectId } from 'mongodb';
import { Value } from '@sinclair/typebox/value';
import { QuerySuggestionSchema, type QuerySuggestion } from '../types/index.mjs';
import type { MongoDatabase, QuerySuggestionDoc } from './mongo.mjs';
import { guard } from './guard.mjs';

const REJECTED_MEMORY_MS: number = 30 * 24 * 3600 * 1000;

export type SuggestionWrite = Omit<QuerySuggestionDoc, '_id' | 'status' | 'createdAt' | 'decidedAt' | 'decidedBy'>;

/** Query changes the tuner proposed, per topic. */
export class QuerySuggestionsRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  /**
   * Adds a pending suggestion unless the same change is already pending, or was rejected in the
   * last 30 days (so a rejected idea isn't proposed again straight away). Returns whether it was added.
   */
  public async addIfNew(s: SuggestionWrite, now: Date = new Date()): Promise<boolean> {
    return guard('suggestions.addIfNew', async () => {
      const c = this.mongo.collections.querySuggestions;
      const same = { topicId: s.topicId, action: s.action, queryId: s.queryId, after: s.after };
      const dup = await c.findOne({
        ...same,
        $or: [{ status: 'pending' }, { status: 'rejected', decidedAt: { $gte: new Date(now.getTime() - REJECTED_MEMORY_MS) } }],
      });
      if (dup) return false;
      await c.insertOne({ ...s, _id: new ObjectId(), status: 'pending', createdAt: now, decidedAt: null, decidedBy: null });
      return true;
    });
  }

  public async pendingForTopic(topicId: string): Promise<QuerySuggestion[]> {
    return guard('suggestions.pendingForTopic', async () => {
      const docs = await this.mongo.collections.querySuggestions.find({ topicId, status: 'pending' }).sort({ createdAt: -1 }).toArray();
      return docs.map((d) => this.toDomain(d));
    });
  }

  public async pendingAll(): Promise<QuerySuggestion[]> {
    return guard('suggestions.pendingAll', async () => {
      const docs = await this.mongo.collections.querySuggestions.find({ status: 'pending' }).sort({ createdAt: -1 }).toArray();
      return docs.map((d) => this.toDomain(d));
    });
  }

  public async find(id: string): Promise<QuerySuggestion | null> {
    if (!ObjectId.isValid(id)) return null;
    return guard('suggestions.find', async () => {
      const doc = await this.mongo.collections.querySuggestions.findOne({ _id: new ObjectId(id) });
      return doc ? this.toDomain(doc) : null;
    });
  }

  /** Moves a pending suggestion to accepted or rejected. False if it was not pending. */
  public async decide(id: string, status: 'accepted' | 'rejected', by: string): Promise<boolean> {
    if (!ObjectId.isValid(id)) return false;
    return guard('suggestions.decide', async () => {
      const res = await this.mongo.collections.querySuggestions.updateOne(
        { _id: new ObjectId(id), status: 'pending' },
        { $set: { status, decidedAt: new Date(), decidedBy: by } },
      );
      return res.modifiedCount === 1;
    });
  }

  public async deleteForTopic(topicId: string): Promise<void> {
    await guard('suggestions.deleteForTopic', async () => {
      await this.mongo.collections.querySuggestions.deleteMany({ topicId });
    });
  }

  private toDomain(d: QuerySuggestionDoc): QuerySuggestion {
    return Value.Parse(QuerySuggestionSchema, {
      id: d._id.toHexString(),
      topicId: d.topicId,
      userId: d.userId,
      action: d.action,
      queryId: d.queryId ?? null,
      before: d.before ?? null,
      after: d.after ?? null,
      rationale: d.rationale,
      evidenceVideoIds: d.evidenceVideoIds ?? [],
      status: d.status,
      createdAt: d.createdAt.toISOString(),
      decidedAt: d.decidedAt ? d.decidedAt.toISOString() : null,
    });
  }
}
