import type { Rating } from '../types/index.mjs';
import type { RatingsRepository } from '../repository/ratings.repository.mjs';
import type { VideosRepository } from '../repository/videos.repository.mjs';

/** Legacy 1-5 star ratings, kept for history and older app builds. Learning now happens in FeedbackService. */
export class RatingsService {

  public constructor(
    private readonly ratings: RatingsRepository,
    private readonly videos: VideosRepository,
  ) {}

  public async submit(videoId: string, rating: number, topicId: string | null, feedback: string | null, userId: string | null): Promise<Rating | null> {
    const video = await this.videos.findById(videoId);
    if (!video) return null;
    return this.ratings.add({ videoId, rating, topicId, feedback, userId });
  }

  /** The caller's own ratings of a video. */
  public async forVideo(userId: string, videoId: string): Promise<{ ratings: Rating[]; averageRating: number; total: number }> {
    const rows = await this.ratings.forVideo(userId, videoId);
    const total = rows.length;
    const averageRating = total === 0 ? 0 : rows.reduce((s, r) => s + r.rating, 0) / total;
    return { ratings: rows, averageRating, total };
  }
}
