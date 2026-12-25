import type { TopicProfile } from '../types/index.mjs';
import type { TopicProfilesRepository } from '../repository/topic-profiles.repository.mjs';
import type { TopicsRepository } from '../repository/topics.repository.mjs';
import type { TuningService } from '../tuning/tuning.service.mjs';

export type TuningPanel = {
  topicId: string;
  /** The caller's taste profile for the topic (null until the first tune). */
  profile: TopicProfile | null;
};

/** The "AI suggestions" panel of one topic, as the caller sees it. */
export class TuningPanelService {

  public constructor(
    private readonly topics: TopicsRepository,
    private readonly profiles: TopicProfilesRepository,
    private readonly tuning: TuningService,
  ) {}

  public async panel(userId: string, topicId: string): Promise<TuningPanel | null> {
    if (!(await this.topics.findById(topicId))) return null;
    const profile = await this.profiles.get(userId, topicId);
    return { topicId, profile: profile && profile.version > 0 ? profile : null };
  }

  /** Tunes now (no debounce), for the "Tune now" button. Null when the topic doesn't exist. */
  public async tuneNow(userId: string, topicId: string): Promise<TuningPanel | null> {
    if (!(await this.topics.findById(topicId))) return null;
    await this.tuning.tuneNow(userId, topicId);
    return this.panel(userId, topicId);
  }
}
