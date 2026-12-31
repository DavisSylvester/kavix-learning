import type { IVideoExclusions } from '../interfaces/index.mjs';
import type { BlockDoc, MongoDatabase } from './mongo.mjs';
import { guard } from './guard.mjs';

export type BlockEntry = { type: 'video' | 'channel'; id: string; title: string | null; createdAt: string };

/** Each user's blocked videos and channels. Implements IVideoExclusions for lists and digests. */
export class BlocksRepository implements IVideoExclusions {

  public constructor(private readonly mongo: MongoDatabase) {}

  public async current(userId: string): Promise<{ videoIds: string[]; channelIds: string[] }> {
    return guard('blocks.current', async () => {
      const docs = await this.mongo.collections.blocks.find({ userId }).toArray();
      return {
        videoIds: docs.filter((d) => d.type === 'video').map((d) => d.id),
        channelIds: docs.filter((d) => d.type === 'channel').map((d) => d.id),
      };
    });
  }

  public async list(userId: string): Promise<BlockEntry[]> {
    return guard('blocks.list', async () => {
      const docs = await this.mongo.collections.blocks.find({ userId }).sort({ createdAt: -1 }).toArray();
      return docs.map((d) => ({ type: d.type, id: d.id, title: d.title ?? null, createdAt: d.createdAt.toISOString() }));
    });
  }

  public async add(userId: string, type: BlockDoc['type'], id: string, title: string | null): Promise<void> {
    await guard('blocks.add', async () => {
      await this.mongo.collections.blocks.updateOne({ userId, type, id }, { $set: { title }, $setOnInsert: { createdAt: new Date() } }, { upsert: true });
    });
  }

  public async remove(userId: string, type: BlockDoc['type'], id: string): Promise<boolean> {
    return guard('blocks.remove', async () => (await this.mongo.collections.blocks.deleteOne({ userId, type, id })).deletedCount === 1);
  }
}
