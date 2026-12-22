import type { MongoDatabase, OverrideDoc } from './mongo.mjs';
import { guard } from './guard.mjs';

export type OverrideSource = { videoId: string; channelId: string | null; channelTitle: string | null; title: string | null };

/** How many corrections for one channel turn into a hint for future runs. */
const CATEGORY_HINT_MIN: number = 2;
const SHORT_HINT_MIN: number = 3;

/** The user's manual corrections (category, "this is a Short"). Future subscription runs learn from them. */
export class OverridesRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  public async upsertCategory(src: OverrideSource, parentCategory: string, subCategory: string | null): Promise<void> {
    await guard('overrides.upsertCategory', async () => {
      await this.mongo.collections.overrides.updateOne(
        { kind: 'category', videoId: src.videoId },
        { $set: { channelId: src.channelId, channelTitle: src.channelTitle, title: src.title, parentCategory, subCategory, isShort: null }, $setOnInsert: { createdAt: new Date() } },
        { upsert: true },
      );
    });
  }

  public async upsertShort(src: OverrideSource): Promise<void> {
    await guard('overrides.upsertShort', async () => {
      await this.mongo.collections.overrides.updateOne(
        { kind: 'short', videoId: src.videoId },
        { $set: { channelId: src.channelId, channelTitle: src.channelTitle, title: src.title, parentCategory: null, subCategory: null, isShort: true }, $setOnInsert: { createdAt: new Date() } },
        { upsert: true },
      );
    });
  }

  public async removeShort(videoId: string): Promise<void> {
    await guard('overrides.removeShort', async () => {
      await this.mongo.collections.overrides.deleteOne({ kind: 'short', videoId });
    });
  }

  /** Per-video category corrections: videoId -> { parent, sub }. */
  public async categoryByVideo(): Promise<Map<string, { parentCategory: string; subCategory: string | null }>> {
    return guard('overrides.categoryByVideo', async () => {
      const docs = await this.mongo.collections.overrides.find({ kind: 'category' }).toArray();
      const map = new Map<string, { parentCategory: string; subCategory: string | null }>();
      for (const d of docs) {
        if (d.parentCategory) map.set(d.videoId, { parentCategory: d.parentCategory, subCategory: d.subCategory ?? null });
      }
      return map;
    });
  }

  /** Channel title -> category, once the user corrected that channel at least twice to the same category. */
  public async channelCategoryHints(): Promise<Record<string, string>> {
    return guard('overrides.channelCategoryHints', async () => {
      const docs = await this.mongo.collections.overrides.find({ kind: 'category' }).toArray();
      const counts = new Map<string, Map<string, number>>();
      for (const d of docs) {
        if (!d.channelTitle || !d.parentCategory) continue;
        const perChannel = counts.get(d.channelTitle) ?? new Map<string, number>();
        perChannel.set(d.parentCategory, (perChannel.get(d.parentCategory) ?? 0) + 1);
        counts.set(d.channelTitle, perChannel);
      }
      const hints: Record<string, string> = {};
      for (const [channel, perChannel] of counts) {
        let best = 0;
        for (const [category, n] of perChannel) {
          if (n >= CATEGORY_HINT_MIN && n > best) {
            best = n;
            hints[channel] = category;
          }
        }
      }
      return hints;
    });
  }

  /** Video ids marked as Shorts, and channel titles marked 3+ times (all of their videos count as Shorts). */
  public async shorts(): Promise<{ videoIds: Set<string>; channelTitles: Set<string> }> {
    return guard('overrides.shorts', async () => {
      const docs: OverrideDoc[] = await this.mongo.collections.overrides.find({ kind: 'short' }).toArray();
      const perChannel = new Map<string, number>();
      for (const d of docs) {
        if (d.channelTitle) perChannel.set(d.channelTitle, (perChannel.get(d.channelTitle) ?? 0) + 1);
      }
      return {
        videoIds: new Set(docs.map((d) => d.videoId)),
        channelTitles: new Set([...perChannel].filter(([, n]) => n >= SHORT_HINT_MIN).map(([c]) => c)),
      };
    });
  }
}
