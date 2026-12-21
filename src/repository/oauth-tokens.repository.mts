import type { MongoDatabase, OAuthTokenDoc } from './mongo.mjs';
import { guard } from './guard.mjs';

/** Stored OAuth refresh tokens, one document per provider (`_id: 'youtube'`). */
export class OAuthTokensRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  public async get(id: string): Promise<OAuthTokenDoc | null> {
    return guard('oauthTokens.get', async () => this.mongo.collections.oauthTokens.findOne({ _id: id }));
  }

  public async save(id: string, refreshToken: string, scope: string): Promise<void> {
    await guard('oauthTokens.save', async () => {
      await this.mongo.collections.oauthTokens.updateOne({ _id: id }, { $set: { refreshToken, scope, updatedAt: new Date() } }, { upsert: true });
    });
  }

  public async remove(id: string): Promise<boolean> {
    return guard('oauthTokens.remove', async () => (await this.mongo.collections.oauthTokens.deleteOne({ _id: id })).deletedCount === 1);
  }
}
