import { Value } from '@sinclair/typebox/value';
import { PreferenceSchema, type Preference, type PreferenceKind } from '../types/index.mjs';
import type { MongoDatabase } from './mongo.mjs';
import { guard } from './guard.mjs';

/** Learned preference scores (per channel, keyword or category), nudged by ratings. Range is clamped to [-1, 1]. */
export class PreferencesRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  public async nudge(kind: PreferenceKind, topicId: string | null, key: string, delta: number): Promise<void> {
    await guard('preferences.nudge', async () => {
      const c = this.mongo.collections.preferences;
      const existing = await c.findOne({ kind, topicId, key });
      const score = Math.max(-1, Math.min(1, (existing?.score ?? 0) + delta));
      await c.updateOne({ kind, topicId, key }, { $set: { score, updatedAt: new Date() } }, { upsert: true });
    });
  }

  public async list(kind: PreferenceKind, topicId: string | null): Promise<Preference[]> {
    return guard('preferences.list', async () => {
      const docs = await this.mongo.collections.preferences.find({ kind, topicId }).sort({ score: -1 }).toArray();
      return docs.map((d) => Value.Parse(PreferenceSchema, { kind: d.kind, topicId: d.topicId ?? null, key: d.key, score: d.score }));
    });
  }

  public async scoreMap(kind: PreferenceKind, topicId: string | null): Promise<Map<string, number>> {
    const prefs = await this.list(kind, topicId);
    return new Map(prefs.map((p) => [p.key, p.score]));
  }

  public async deleteForTopic(topicId: string): Promise<void> {
    await guard('preferences.deleteForTopic', async () => {
      await this.mongo.collections.preferences.deleteMany({ topicId });
    });
  }
}
