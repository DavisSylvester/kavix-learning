import type { Stats } from '../types/index.mjs';
import type { VideosRepository } from '../repository/videos.repository.mjs';
import type { TopicsRepository } from '../repository/topics.repository.mjs';
import type { RatingsRepository } from '../repository/ratings.repository.mjs';
import type { RunsRepository } from '../repository/runs.repository.mjs';

export class StatsService {

  public constructor(
    private readonly videos: VideosRepository,
    private readonly topics: TopicsRepository,
    private readonly ratings: RatingsRepository,
    private readonly runs: RunsRepository,
  ) {}

  /** "Today" is the UTC day, as before the migration. */
  public async get(now: Date = new Date()): Promise<Stats> {
    const start = new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
    const end = new Date(start.getTime() + 24 * 3600 * 1000);
    const [totalVideos, totalTopics, ratingSummary, runsToday, runIds] = await Promise.all([
      this.videos.count(),
      this.topics.count(),
      this.ratings.summary(),
      this.runs.countStartedBetween(start, end),
      this.runs.idsStartedBetween(start, end),
    ]);
    return {
      totalVideos,
      totalTopics,
      totalRatings: ratingSummary.total,
      runsToday,
      videosDiscoveredToday: runIds.length > 0 ? await this.runs.distinctVideosForRuns(runIds) : 0,
      avgRating: Math.round(ratingSummary.average * 10) / 10,
    };
  }
}
