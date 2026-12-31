import type { Verdict, Video, VideoSource } from '../types/index.mjs';
import type { FeedbackRepository } from '../repository/feedback.repository.mjs';
import type { TasteRepository } from '../repository/taste.repository.mjs';
import type { VideosRepository } from '../repository/videos.repository.mjs';
import type { RunsRepository } from '../repository/runs.repository.mjs';
import type { RatingsRepository } from '../repository/ratings.repository.mjs';
import type { QueueRepository } from '../repository/queue.repository.mjs';
import type { OverridesRepository } from '../repository/overrides.repository.mjs';
import type { IVideoExclusions } from '../interfaces/index.mjs';
import type { TopicsRepository } from '../repository/topics.repository.mjs';

/** `rating` is the legacy 1-5 star value; `verdict` and `reasons` are the caller's thumbs feedback. */
export type VideoWithRating = Video & { rating: number | null; verdict: Verdict | null; reasons: string[] };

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
    private readonly feedback: FeedbackRepository,
    private readonly taste: TasteRepository,
    private readonly topics: TopicsRepository,
  ) {}

  /**
   * The caller's feed: only videos their own runs found. Their blocks and hides apply and their
   * verdicts are attached. Another user's topic id gives an empty page.
   */
  public async list(p: VideoListParams, userId: string): Promise<{ videos: VideoWithRating[]; total: number; page: number; pageSize: number }> {
    const mine = await this.runs.videoIdsForOwner(userId);
    const videoIds = p.topicId !== null
      ? (await this.topics.findOwned(p.topicId, userId)) ? await this.runs.videoIdsForTopic(p.topicId) : []
      : mine;
    const blocked = await this.exclusions.current(userId);
    const taste = await this.taste.load(userId, p.topicId);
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
      excludeVideoIds: [...blocked.videoIds, ...taste.seenVideos],
      excludeChannelIds: [...blocked.channelIds, ...taste.blockedChannels],
    });
    const ids = page.videos.map((v) => v.videoId);
    const ratings = await this.ratings.latestByVideo(userId, ids);
    const verdicts = await this.feedback.verdictsFor(userId, ids);
    return {
      videos: page.videos.map((v) => ({
        ...v,
        rating: ratings.get(v.videoId) ?? null,
        verdict: verdicts.get(v.videoId)?.verdict ?? null,
        reasons: verdicts.get(v.videoId)?.reasons ?? [],
      })),
      total: page.total,
      page: p.page,
      pageSize: p.pageSize,
    };
  }

  /** Categories of the caller's videos. */
  public async categories(userId: string): Promise<string[]> {
    return this.videos.listCategories(await this.runs.videoIdsForOwner(userId));
  }

  /**
   * Recategorizes a video in the caller's feed and remembers the correction, so their later subscription runs
   * categorize like them. The category itself is stored on the shared video.
   */
  public async setCategory(userId: string, videoId: string, parentCategory: string | null, subCategory: string | null): Promise<boolean> {
    if (!(await this.runs.ownerHasVideo(userId, videoId))) return false;
    const updated = await this.videos.setCategory(videoId, parentCategory, subCategory);
    if (!updated || !parentCategory) return updated;
    const video = await this.videos.findById(videoId);
    await this.overrides.upsertCategory(
      userId,
      { videoId, channelId: video?.channelId ?? null, channelTitle: video?.channelTitle ?? null, title: video?.title ?? null },
      parentCategory,
      subCategory,
    );
    return true;
  }

  /** Marks or unmarks a Short and remembers it (three Shorts from one channel make the channel's uploads Shorts). */
  public async setShort(userId: string, videoId: string, isShort: boolean): Promise<boolean> {
    if (!(await this.runs.ownerHasVideo(userId, videoId))) return false;
    const updated = await this.videos.setShort(videoId, isShort);
    if (!updated) return false;
    if (!isShort) {
      await this.overrides.removeShort(userId, videoId);
      return true;
    }
    const video = await this.videos.findById(videoId);
    await this.overrides.upsertShort(userId, { videoId, channelId: video?.channelId ?? null, channelTitle: video?.channelTitle ?? null, title: video?.title ?? null });
    return true;
  }

  /** Takes a video out of the caller's feed with their ratings, verdicts and queue entry. Other users keep it. */
  public async delete(userId: string, videoId: string): Promise<boolean> {
    const removed = await this.runs.deleteVideoForOwner(userId, videoId);
    if (removed === 0) return false;
    await Promise.all([
      this.ratings.deleteForVideo(userId, videoId),
      this.feedback.deleteForVideo(userId, videoId),
      this.queue.remove(userId, videoId),
    ]);
    return true;
  }
}
