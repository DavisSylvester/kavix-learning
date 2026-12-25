import type { DeviceDoc, MongoDatabase } from './mongo.mjs';
import { guard } from './guard.mjs';

/** FCM registration tokens per user. A token moves to whoever registered it last. */
export class DevicesRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  public async register(token: string, userId: string, platform: DeviceDoc['platform']): Promise<void> {
    await guard('devices.register', async () => {
      await this.mongo.collections.devices.updateOne({ _id: token }, { $set: { userId, platform, updatedAt: new Date() } }, { upsert: true });
    });
  }

  public async remove(token: string, userId: string | null = null): Promise<boolean> {
    return guard('devices.remove', async () => {
      const res = await this.mongo.collections.devices.deleteOne(userId ? { _id: token, userId } : { _id: token });
      return res.deletedCount === 1;
    });
  }

  public async tokensFor(userId: string): Promise<string[]> {
    return guard('devices.tokensFor', async () => (await this.mongo.collections.devices.find({ userId }).toArray()).map((d) => d._id));
  }
}
