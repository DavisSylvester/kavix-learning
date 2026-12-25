import type { IBetterPick } from './i-better-pick';
import type { ITopicProfile } from './i-topic-profile';
import type { IQuerySuggestion } from './i-query-suggestion';

/** `GET /v1/topics/:id/tuning`. */
export interface ITuningPanel {
  topicId: string;
  profile: ITopicProfile | null;
  betterPicks: IBetterPick[];
  refine: { refinesToday: number; cap: number; allowed: boolean; reason: string | null };
  suggestions: IQuerySuggestion[];
  canDecide: boolean;
  tunePrompt: boolean;
  dislikesSinceReview: number;
}
