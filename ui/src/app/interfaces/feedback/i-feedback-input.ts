import type { Verdict } from './i-reason-info';

/** Body of `POST /v1/feedback`. */
export interface IFeedbackInput {
  videoId: string;
  verdict: Verdict;
  reasons: string[];
  note?: string | null;
  topicId?: string | null;
  surface?: 'web' | 'mobile' | 'player';
  watchedSeconds?: number | null;
  channelScope?: 'topic' | 'global';
}
