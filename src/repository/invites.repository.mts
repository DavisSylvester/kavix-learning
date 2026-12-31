import { Value } from '@sinclair/typebox/value';
import { InviteSchema, type Invite, type InviteMethod } from '../types/index.mjs';
import type { InviteDoc, MongoDatabase } from './mongo.mjs';
import { guard } from './guard.mjs';

/** People the admin invited. The id is the lower-cased email. */
export class InvitesRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  public async list(): Promise<Invite[]> {
    return guard('invites.list', async () => {
      const docs = await this.mongo.collections.invites.find().sort({ invitedAt: -1 }).toArray();
      return docs.map((d) => this.toDomain(d));
    });
  }

  public async find(email: string): Promise<InviteDoc | null> {
    return guard('invites.find', async () => this.mongo.collections.invites.findOne({ _id: email.toLowerCase() }));
  }

  public async findByAuth0UserId(auth0UserId: string): Promise<InviteDoc | null> {
    return guard('invites.findByAuth0UserId', async () => this.mongo.collections.invites.findOne({ auth0UserId }));
  }

  /** Creates the invite, or makes a revoked one active again with the new details. */
  public async upsertActive(input: { email: string; name: string | null; method: InviteMethod; invitedBy: string; auth0UserId: string | null }): Promise<Invite> {
    return guard('invites.upsertActive', async () => {
      const email = input.email.toLowerCase();
      const doc = await this.mongo.collections.invites.findOneAndUpdate(
        { _id: email },
        {
          $set: { email, name: input.name, method: input.method, status: 'active', invitedBy: input.invitedBy, invitedAt: new Date(), revokedAt: null, ...(input.auth0UserId ? { auth0UserId: input.auth0UserId } : {}) },
          $setOnInsert: { lastSeenAt: null, ...(input.auth0UserId ? {} : { auth0UserId: null }) },
        },
        { upsert: true, returnDocument: 'after' },
      );
      if (!doc) throw new Error('Invite upsert returned nothing');
      return this.toDomain(doc);
    });
  }

  public async revoke(email: string): Promise<InviteDoc | null> {
    return guard('invites.revoke', async () => this.mongo.collections.invites.findOneAndUpdate(
      { _id: email.toLowerCase(), status: 'active' },
      { $set: { status: 'revoked', revokedAt: new Date() } },
      { returnDocument: 'after' },
    ));
  }

  /** Records that the invited user signed in (their Auth0 id and when). */
  public async markSeen(email: string, auth0UserId: string, at: Date): Promise<void> {
    await guard('invites.markSeen', async () => {
      await this.mongo.collections.invites.updateOne({ _id: email.toLowerCase() }, { $set: { auth0UserId, lastSeenAt: at } });
    });
  }

  public toDomain(doc: InviteDoc): Invite {
    return Value.Parse(InviteSchema, {
      email: doc.email,
      name: doc.name ?? null,
      method: doc.method,
      status: doc.status,
      invitedAt: doc.invitedAt.toISOString(),
      lastSeenAt: doc.lastSeenAt ? doc.lastSeenAt.toISOString() : null,
      revokedAt: doc.revokedAt ? doc.revokedAt.toISOString() : null,
    });
  }
}
