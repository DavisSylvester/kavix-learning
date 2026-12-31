import type { MongoDatabase, OAuthTokenDoc } from './mongo.mjs';
import { guard } from './guard.mjs';

/** The token id of one user's YouTube connection. */
export const youtubeTokenId = (userId: string): string => `youtube:${userId}`;

/** Stored OAuth refresh tokens, one document per provider and user (`_id: 'youtube:<userId>'`). */
export class OAuthTokensRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  /** Users who have connected YouTube (the daily job reads each one's subscriptions). */
  public async youtubeUsers(): Promise<string[]> {
    return guard('oauthTokens.youtubeUsers', async () => {
      const docs = await this.mongo.collections.oauthTokens.find({ _id: { $regex: '^youtube:' } }, { projection: { _id: 1 } }).toArray();
      return docs.map((d) => d._id.slice('youtube:'.length)).filter((u) => u.length > 0);
    });
  }

  public async get(id: string): Promise<OAuthTokenDoc | null> {
    return guard('oauthTokens.get', async () => this.mongo.collections.oauthTokens.findOne({ _id: id }));
  }

  public async save(id: string, refreshToken: string, scope: string): Promise<void> {
    await guard('oauthTokens.save', async () => {
      const userId = id.startsWith('youtube:') ? id.slice('youtube:'.length) : undefined;
      await this.mongo.collections.oauthTokens.updateOne({ _id: id }, { $set: { refreshToken, scope, updatedAt: new Date(), ...(userId ? { userId } : {}) } }, { upsert: true });
    });
  }

  public async remove(id: string): Promise<boolean> {
    return guard('oauthTokens.remove', async () => (await this.mongo.collections.oauthTokens.deleteOne({ _id: id })).deletedCount === 1);
  }
}
