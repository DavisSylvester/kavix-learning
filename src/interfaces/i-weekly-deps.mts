import type { IDigestNotifier } from './i-digest-notifier.mjs';
import type { FeedbackRepository } from '../repository/feedback.repository.mjs';
import type { TopicsRepository } from '../repository/topics.repository.mjs';
import type { TopicProfilesRepository } from '../repository/topic-profiles.repository.mjs';
import type { QuerySuggestionsRepository } from '../repository/query-suggestions.repository.mjs';
import type { BetterPicksRepository } from '../repository/better-picks.repository.mjs';

/** Everything the weekly summary needs, supplied by the composition root. */
export interface IWeeklyDeps {
  feedback: FeedbackRepository;
  topics: TopicsRepository;
  profiles: TopicProfilesRepository;
  suggestions: QuerySuggestionsRepository;
  picks: BetterPicksRepository;
  notifiers: IDigestNotifier[];
  /** The summary goes to the owner (the notifiers' recipient); their profiles are shown. */
  ownerSub: string;
  webBaseUrl: string;
  now?: () => Date;
}
