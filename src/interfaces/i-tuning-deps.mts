import type { IJobDispatcher } from './i-job-dispatcher.mjs';
import type { ITopicTuner } from './i-topic-tuner.mjs';
import type { TopicProfilesRepository } from '../repository/topic-profiles.repository.mjs';
import type { FeedbackRepository } from '../repository/feedback.repository.mjs';
import type { VideosRepository } from '../repository/videos.repository.mjs';
import type { TopicsRepository } from '../repository/topics.repository.mjs';

/** Everything the tuning service needs, supplied by the composition root. */
export interface ITuningDeps {
  profiles: TopicProfilesRepository;
  feedback: FeedbackRepository;
  videos: VideosRepository;
  topics: TopicsRepository;
  /** Null = tuning is off (no Claude credentials configured). */
  tuner: ITopicTuner | null;
  dispatcher: IJobDispatcher;
  debounceMs: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
}
