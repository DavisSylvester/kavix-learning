import { ObjectId } from 'mongodb';
import { Value } from '@sinclair/typebox/value';
import { QueueItemSchema, type QueueItem } from '../types/index.mjs';
import type { MongoDatabase, QueueDoc } from './mongo.mjs';
import { guard } from './guard.mjs';

/** Each signed-in user's watch queue, ordered by `position`. */
export class QueueRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  public async list(userId: string): Promise<QueueItem[]> {
    return guard('queue.list', async () => {
      const docs = await this.mongo.collections.queue.find({ userId }).sort({ position: 1 }).toArray();
      return docs.map((d) => this.toDomain(d));
    });
  }

  /** Adds a video at the end; returns the existing item if it is already queued. */
  public async add(item: Omit<QueueDoc, '_id' | 'position' | 'addedAt'>): Promise<QueueItem> {
    return guard('queue.add', async () => {
      const c = this.mongo.collections.queue;
      const existing = await c.findOne({ userId: item.userId, videoId: item.videoId });
      if (existing) return this.toDomain(existing);
      const last = await c.findOne({ userId: item.userId }, { sort: { position: -1 } });
      const doc: QueueDoc = { _id: new ObjectId(), ...item, position: (last?.position ?? -1) + 1, addedAt: new Date() };
      await c.insertOne(doc);
      return this.toDomain(doc);
    });
  }

  public async remove(userId: string, videoId: string): Promise<boolean> {
    return guard('queue.remove', async () => {
      const res = await this.mongo.collections.queue.deleteOne({ userId, videoId });
      await this.renumber(userId);
      return res.deletedCount === 1;
    });
  }

  public async removeVideoForAll(videoId: string): Promise<void> {
    await guard('queue.removeVideoForAll', async () => {
      await this.mongo.collections.queue.deleteMany({ videoId });
    });
  }

  /** Puts the queue in exactly this order. Ids not in the queue are ignored; queued ids left out keep their relative order at the end. */
  public async reorder(userId: string, videoIds: string[]): Promise<QueueItem[]> {
    return guard('queue.reorder', async () => {
      const current = await this.list(userId);
      const wanted = videoIds.filter((id) => current.some((i) => i.videoId === id));
      const rest = current.map((i) => i.videoId).filter((id) => !wanted.includes(id));
      const order = [...wanted, ...rest];
      if (order.length > 0) {
        await this.mongo.collections.queue.bulkWrite(
          order.map((videoId, position) => ({ updateOne: { filter: { userId, videoId }, update: { $set: { position } } } })),
        );
      }
      return this.list(userId);
    });
  }

  public async clear(userId: string): Promise<number> {
    return guard('queue.clear', async () => (await this.mongo.collections.queue.deleteMany({ userId })).deletedCount);
  }

  private async renumber(userId: string): Promise<void> {
    const items = await this.list(userId);
    if (items.length === 0) return;
    await this.mongo.collections.queue.bulkWrite(
      items.map((item, position) => ({ updateOne: { filter: { userId, videoId: item.videoId }, update: { $set: { position } } } })),
    );
  }

  private toDomain(doc: QueueDoc): QueueItem {
    return Value.Parse(QueueItemSchema, {
      id: doc._id.toHexString(),
      userId: doc.userId,
      videoId: doc.videoId,
      title: doc.title,
      channelTitle: doc.channelTitle ?? null,
      thumbnailUrl: doc.thumbnailUrl ?? null,
      position: doc.position,
      addedAt: doc.addedAt.toISOString(),
    });
  }
}
