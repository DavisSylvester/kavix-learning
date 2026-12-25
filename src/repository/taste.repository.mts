import type { PatternKey, TasteRuleKind } from '../types/index.mjs';
import type { ITaste } from '../interfaces/index.mjs';
import { emptyTaste } from '../feedback/taste.mjs';
import type { MongoDatabase, TasteRuleDoc } from './mongo.mjs';
import { guard } from './guard.mjs';

export const GLOBAL_SCOPE: string = 'global';

/** Per-user learned rules (soft weights and hard hides). Weights are clamped to [-1, 1]. */
export class TasteRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  public async adjust(userId: string, scope: string, kind: 'channel' | 'pattern', key: string, delta: number): Promise<void> {
    await guard('taste.adjust', async () => {
      const c = this.mongo.collections.tasteRules;
      const existing = await c.findOne({ userId, scope, kind, key });
      const weight = Math.max(-1, Math.min(1, (existing?.weight ?? 0) + delta));
      await c.updateOne(
        { userId, scope, kind, key },
        { $set: { weight, updatedAt: new Date() }, $setOnInsert: { value: null, sourceVideoId: null } },
        { upsert: true },
      );
    });
  }

  /** Lowers the user's length limit to `seconds` (never raises it). */
  public async lowerDurationCap(userId: string, seconds: number): Promise<void> {
    await guard('taste.lowerDurationCap', async () => {
      const c = this.mongo.collections.tasteRules;
      const filter = { userId, scope: GLOBAL_SCOPE, kind: 'duration_cap' as const, key: 'max' };
      const existing = await c.findOne(filter);
      const value = existing?.value !== null && existing?.value !== undefined ? Math.min(existing.value, seconds) : seconds;
      await c.updateOne(filter, { $set: { value, weight: 0, updatedAt: new Date() }, $setOnInsert: { sourceVideoId: null } }, { upsert: true });
    });
  }

  public async addHard(userId: string, scope: string, kind: 'channel_block' | 'seen', key: string, sourceVideoId: string): Promise<void> {
    await guard('taste.addHard', async () => {
      await this.mongo.collections.tasteRules.updateOne(
        { userId, scope, kind, key },
        { $set: { weight: -1, value: null, sourceVideoId, updatedAt: new Date() } },
        { upsert: true },
      );
    });
  }

  /** Undo: removes hard rules that one video's feedback created. */
  public async removeHardFrom(userId: string, sourceVideoId: string): Promise<void> {
    await guard('taste.removeHardFrom', async () => {
      await this.mongo.collections.tasteRules.deleteMany({ userId, sourceVideoId, kind: { $in: ['channel_block', 'seen'] } });
    });
  }

  public async removeRule(userId: string, scope: string, kind: TasteRuleKind, key: string): Promise<boolean> {
    return guard('taste.removeRule', async () => (await this.mongo.collections.tasteRules.deleteOne({ userId, scope, kind, key })).deletedCount === 1);
  }

  public async listForUser(userId: string): Promise<TasteRuleDoc[]> {
    return guard('taste.listForUser', async () => this.mongo.collections.tasteRules.find({ userId }).sort({ updatedAt: -1 }).toArray());
  }

  /** The rules that apply everywhere plus those of one topic (when given). Unknown users get an empty taste. */
  public async load(userId: string | null, topicId: string | null): Promise<ITaste> {
    if (!userId) return emptyTaste();
    return guard('taste.load', async () => {
      const scopes = topicId ? [GLOBAL_SCOPE, topicId] : [GLOBAL_SCOPE];
      const docs = await this.mongo.collections.tasteRules.find({ userId, scope: { $in: scopes } }).toArray();
      const taste = emptyTaste();
      for (const d of docs) {
        switch (d.kind) {
          case 'channel_block': taste.blockedChannels.add(d.key); break;
          case 'seen': taste.seenVideos.add(d.key); break;
          case 'channel': taste.channelWeights.set(d.key, clamp((taste.channelWeights.get(d.key) ?? 0) + d.weight)); break;
          case 'pattern': {
            const key = d.key as PatternKey;
            taste.patternWeights.set(key, clamp((taste.patternWeights.get(key) ?? 0) + d.weight));
            break;
          }
          case 'duration_cap': taste.durationCapSeconds = d.value; break;
        }
      }
      return taste;
    });
  }
}

function clamp(n: number): number {
  return Math.max(-1, Math.min(1, n));
}
