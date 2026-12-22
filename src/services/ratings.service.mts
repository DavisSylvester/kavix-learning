import type { Rating } from '../types/index.mjs';
import type { RatingsRepository } from '../repository/ratings.repository.mjs';
import type { VideosRepository } from '../repository/videos.repository.mjs';
import type { PreferencesRepository } from '../repository/preferences.repository.mjs';

/** Ratings, which also teach the ranker: each rating nudges the channel and category preference. */
export class RatingsService {

  public constructor(
    private readonly ratings: RatingsRepository,
    private readonly videos: VideosRepository,
    private readonly preferences: PreferencesRepository,
  ) {}

  public async submit(videoId: string, rating: number, topicId: string | null, feedback: string | null, userId: string | null): Promise<Rating | null> {
    const video = await this.videos.findById(videoId);
    if (!video) return null;
    const saved = await this.ratings.add({ videoId, rating, topicId, feedback, userId });
    const delta = (rating - 3) * 0.1;
    if (delta !== 0) {
      if (video.channelId) await this.preferences.nudge('channel', topicId, video.channelId, delta);
      if (video.parentCategory) await this.preferences.nudge('category', null, video.parentCategory, delta);
    }
    return saved;
  }

  public async forVideo(videoId: string): Promise<{ ratings: Rating[]; averageRating: number; total: number }> {
    const rows = await this.ratings.forVideo(videoId);
    const total = rows.length;
    const averageRating = total === 0 ? 0 : rows.reduce((s, r) => s + r.rating, 0) / total;
    return { ratings: rows, averageRating, total };
  }
}
