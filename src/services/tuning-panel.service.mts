import type { TopicProfile, Video } from '../types/index.mjs';
import type { TopicProfilesRepository } from '../repository/topic-profiles.repository.mjs';
import type { TopicsRepository } from '../repository/topics.repository.mjs';
import type { BetterPicksRepository } from '../repository/better-picks.repository.mjs';
import type { VideosRepository } from '../repository/videos.repository.mjs';
import type { FeedbackRepository } from '../repository/feedback.repository.mjs';
import type { TuningService } from '../tuning/tuning.service.mjs';
import type { QuotaGuard } from '../tuning/quota-guard.mjs';

const PICKS_SHOWN: number = 10;

export type BetterPick = Video & {
  score: number;
  summary: string | null;
  reason: string | null;
  query: string;
  becauseOf: { videoId: string; title: string } | null;
  foundAt: string;
};

export type TuningPanel = {
  topicId: string;
  /** The caller's taste profile for the topic (null until the first tune). */
  profile: TopicProfile | null;
  /** Refined-search results not yet judged or dismissed, newest first. */
  betterPicks: BetterPick[];
  /** Today's refine budget. */
  refine: { refinesToday: number; cap: number; allowed: boolean; reason: string | null };
};

/** The "AI suggestions" panel of one topic, as the caller sees it. */
export class TuningPanelService {

  public constructor(
    private readonly topics: TopicsRepository,
    private readonly profiles: TopicProfilesRepository,
    private readonly tuning: TuningService,
    private readonly picks: BetterPicksRepository,
    private readonly videos: VideosRepository,
    private readonly feedback: FeedbackRepository,
    private readonly guard: QuotaGuard,
  ) {}

  public async panel(userId: string, topicId: string): Promise<TuningPanel | null> {
    if (!(await this.topics.findById(topicId))) return null;
    const profile = await this.profiles.get(userId, topicId);
    const quota = await this.guard.status();
    return {
      topicId,
      profile: profile && profile.version > 0 ? profile : null,
      betterPicks: await this.betterPicks(userId, topicId),
      refine: { refinesToday: quota.refines, cap: quota.cap, allowed: quota.allowed, reason: quota.reason },
    };
  }

  /** Tunes now (no debounce), for the "Tune now" button. Null when the topic doesn't exist. */
  public async tuneNow(userId: string, topicId: string): Promise<TuningPanel | null> {
    if (!(await this.topics.findById(topicId))) return null;
    await this.tuning.tuneNow(userId, topicId);
    return this.panel(userId, topicId);
  }

  public async dismissPick(userId: string, topicId: string, videoId: string): Promise<boolean> {
    return this.picks.dismiss(userId, topicId, videoId);
  }

  private async betterPicks(userId: string, topicId: string): Promise<BetterPick[]> {
    const rows = await this.picks.list(userId, topicId, PICKS_SHOWN * 2);
    if (rows.length === 0) return [];
    const ids = [...new Set([...rows.map((r) => r.videoId), ...rows.map((r) => r.becauseOfVideoId).filter((v): v is string => v !== null)])];
    const videos = new Map((await this.videos.findByIds(ids)).map((v) => [v.videoId, v]));
    const judged = await this.feedback.verdictsFor(userId, rows.map((r) => r.videoId));
    const out: BetterPick[] = [];
    for (const r of rows) {
      const v = videos.get(r.videoId);
      if (!v || judged.has(r.videoId)) continue;
      const because = r.becauseOfVideoId ? videos.get(r.becauseOfVideoId) : undefined;
      out.push({
        ...v,
        score: r.score,
        summary: r.summary,
        reason: r.reason,
        query: r.query,
        becauseOf: because ? { videoId: because.videoId, title: because.title } : null,
        foundAt: r.createdAt.toISOString(),
      });
      if (out.length >= PICKS_SHOWN) break;
    }
    return out;
  }
}
