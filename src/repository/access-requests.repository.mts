import { Value } from '@sinclair/typebox/value';
import { AccessRequestSchema, type AccessRequest } from '../types/index.mjs';
import type { AccessRequestDoc, MongoDatabase } from './mongo.mjs';
import { guard } from './guard.mjs';

/** Google sign-ins the Auth0 Action refused, so the admin can let those people in. The id is the lower-cased email. */
export class AccessRequestsRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  /** Counts one refused attempt; a dismissed request shows again. */
  public async record(email: string, at: Date = new Date()): Promise<void> {
    await guard('accessRequests.record', async () => {
      const id = email.toLowerCase();
      await this.mongo.collections.accessRequests.updateOne(
        { _id: id },
        { $inc: { attempts: 1 }, $set: { email: id, lastAt: at, dismissedAt: null }, $setOnInsert: { firstAt: at } },
        { upsert: true },
      );
    });
  }

  /** Requests not dismissed, most recent attempt first. */
  public async listOpen(): Promise<AccessRequest[]> {
    return guard('accessRequests.listOpen', async () => {
      const docs = await this.mongo.collections.accessRequests.find({ dismissedAt: null }).sort({ lastAt: -1 }).toArray();
      return docs.map((d) => this.toDomain(d));
    });
  }

  public async dismiss(email: string, at: Date = new Date()): Promise<boolean> {
    return guard('accessRequests.dismiss', async () => (await this.mongo.collections.accessRequests.updateOne(
      { _id: email.toLowerCase(), dismissedAt: null },
      { $set: { dismissedAt: at } },
    )).modifiedCount === 1);
  }

  /** The person was invited: the request is answered. */
  public async remove(email: string): Promise<void> {
    await guard('accessRequests.remove', async () => {
      await this.mongo.collections.accessRequests.deleteOne({ _id: email.toLowerCase() });
    });
  }

  private toDomain(doc: AccessRequestDoc): AccessRequest {
    return Value.Parse(AccessRequestSchema, {
      email: doc.email,
      attempts: doc.attempts,
      firstAt: doc.firstAt.toISOString(),
      lastAt: doc.lastAt.toISOString(),
    });
  }
}
