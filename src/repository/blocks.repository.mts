import type { IVideoExclusions } from '../interfaces/index.mjs';
import type { BlockDoc, MongoDatabase } from './mongo.mjs';
import { guard } from './guard.mjs';

export type BlockEntry = { type: 'video' | 'channel'; id: string; title: string | null; createdAt: string };

/** Blocked videos and channels. Implements IVideoExclusions for lists and digests. */
export class BlocksRepository implements IVideoExclusions {

  public constructor(private readonly mongo: MongoDatabase) {}

  public async current(): Promise<{ videoIds: string[]; channelIds: string[] }> {
    return guard('blocks.current', async () => {
      const docs = await this.mongo.collections.blocks.find().toArray();
      return {
        videoIds: docs.filter((d) => d.type === 'video').map((d) => d.id),
        channelIds: docs.filter((d) => d.type === 'channel').map((d) => d.id),
      };
    });
  }

  public async list(): Promise<BlockEntry[]> {
    return guard('blocks.list', async () => {
      const docs = await this.mongo.collections.blocks.find().sort({ createdAt: -1 }).toArray();
      return docs.map((d) => ({ type: d.type, id: d.id, title: d.title ?? null, createdAt: d.createdAt.toISOString() }));
    });
  }

  public async add(type: BlockDoc['type'], id: string, title: string | null): Promise<void> {
    await guard('blocks.add', async () => {
      await this.mongo.collections.blocks.updateOne({ type, id }, { $set: { title }, $setOnInsert: { createdAt: new Date() } }, { upsert: true });
    });
  }

  public async remove(type: BlockDoc['type'], id: string): Promise<boolean> {
    return guard('blocks.remove', async () => (await this.mongo.collections.blocks.deleteOne({ type, id })).deletedCount === 1);
  }
}
