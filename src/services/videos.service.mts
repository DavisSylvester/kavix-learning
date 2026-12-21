import type { Video, VideoSource } from '../types/index.mjs';
import type { VideosRepository } from '../repository/videos.repository.mjs';
import type { RunsRepository } from '../repository/runs.repository.mjs';
import type { RatingsRepository } from '../repository/ratings.repository.mjs';
import type { QueueRepository } from '../repository/queue.repository.mjs';
import type { OverridesRepository } from '../repository/overrides.repository.mjs';
import type { IVideoExclusions } from '../interfaces/index.mjs';

export type VideoWithRating = Video & { rating: number | null };

export type VideoListParams = {
  page: number;
  pageSize: number;
  date: string | null;
  englishOnly: boolean;
  isShort: boolean | null;
  topicId: string | null;
  source: VideoSource | null;
  category: string | null;
  publishedWithinDays: number | null;
};

export class VideosService {

  public constructor(
    private readonly videos: VideosRepository,
    private readonly runs: RunsRepository,
    private readonly ratings: RatingsRepository,
    private readonly queue: QueueRepository,
    private readonly exclusions: IVideoExclusions,
    private readonly overrides: OverridesRepository,
  ) {}

  public async list(p: VideoListParams): Promise<{ videos: VideoWithRating[]; total: number; page: number; pageSize: number }> {
    const videoIds = p.topicId !== null ? await this.runs.videoIdsForTopic(p.topicId) : null;
    const blocked = await this.exclusions.current();
    const publishedAfter = p.publishedWithinDays !== null ? new Date(Date.now() - p.publishedWithinDays * 24 * 3600 * 1000) : null;
    const page = await this.videos.query({
      page: p.page,
      pageSize: p.pageSize,
      firstSeenOn: p.date,
      englishOnly: p.englishOnly,
      isShort: p.isShort,
      videoIds,
      source: p.source,
      category: p.category,
      publishedAfter,
      excludeVideoIds: blocked.videoIds,
      excludeChannelIds: blocked.channelIds,
    });
    const ratings = await this.ratings.latestByVideo(page.videos.map((v) => v.videoId));
    return {
      videos: page.videos.map((v) => ({ ...v, rating: ratings.get(v.videoId) ?? null })),
      total: page.total,
      page: p.page,
      pageSize: p.pageSize,
    };
  }

  public async categories(): Promise<string[]> {
    return this.videos.listCategories();
  }

  /** Recategorizes a video and remembers the correction, so later subscription runs categorize like the user. */
  public async setCategory(videoId: string, parentCategory: string | null, subCategory: string | null): Promise<boolean> {
    const updated = await this.videos.setCategory(videoId, parentCategory, subCategory);
    if (!updated || !parentCategory) return updated;
    const video = await this.videos.findById(videoId);
    await this.overrides.upsertCategory(
      { videoId, channelId: video?.channelId ?? null, channelTitle: video?.channelTitle ?? null, title: video?.title ?? null },
      parentCategory,
      subCategory,
    );
    return true;
  }

  /** Marks or unmarks a Short and remembers it (three Shorts from one channel make the channel's uploads Shorts). */
  public async setShort(videoId: string, isShort: boolean): Promise<boolean> {
    const updated = await this.videos.setShort(videoId, isShort);
    if (!updated) return false;
    if (!isShort) {
      await this.overrides.removeShort(videoId);
      return true;
    }
    const video = await this.videos.findById(videoId);
    await this.overrides.upsertShort({ videoId, channelId: video?.channelId ?? null, channelTitle: video?.channelTitle ?? null, title: video?.title ?? null });
    return true;
  }

  public async delete(videoId: string): Promise<boolean> {
    const deleted = await this.videos.delete(videoId);
    if (!deleted) return false;
    await Promise.all([this.runs.deleteVideoEverywhere(videoId), this.ratings.deleteForVideo(videoId), this.queue.removeVideoForAll(videoId)]);
    return true;
  }
}
