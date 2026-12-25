import type { IQuotaMeter } from '../interfaces/index.mjs';
import type { MongoDatabase } from './mongo.mjs';
import { guard } from './guard.mjs';

/** The YouTube quota day: it resets at midnight Pacific time. */
export function quotaDay(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Units the API-key YouTube client spent per Pacific day, and how many refines ran. */
export class QuotaLedgerRepository implements IQuotaMeter {

  public constructor(
    private readonly mongo: MongoDatabase,
    private readonly now: () => Date = (): Date => new Date(),
  ) {}

  public async record(units: number): Promise<void> {
    await guard('quota.record', async () => {
      await this.mongo.collections.quotaLedger.updateOne(
        { _id: quotaDay(this.now()) },
        { $inc: { used: units }, $set: { updatedAt: new Date() }, $setOnInsert: { refines: 0 } },
        { upsert: true },
      );
    });
  }

  public async countRefine(): Promise<void> {
    await guard('quota.countRefine', async () => {
      await this.mongo.collections.quotaLedger.updateOne(
        { _id: quotaDay(this.now()) },
        { $inc: { refines: 1 }, $set: { updatedAt: new Date() }, $setOnInsert: { used: 0 } },
        { upsert: true },
      );
    });
  }

  public async today(): Promise<{ day: string; used: number; refines: number }> {
    return guard('quota.today', async () => {
      const day = quotaDay(this.now());
      const doc = await this.mongo.collections.quotaLedger.findOne({ _id: day });
      return { day, used: doc?.used ?? 0, refines: doc?.refines ?? 0 };
    });
  }
}
