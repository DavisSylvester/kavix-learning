import type { Reason, Verdict } from '../types/index.mjs';

/** How a reason chip is shown and how far it applies. */
export interface IReasonInfo {
  id: Reason;
  label: string;
  verdict: Verdict;
  group: 'content' | 'style' | 'format' | 'hard' | 'like';
  /** `topic` = only the topic the video came from; `global` = everywhere; `hard` = hides outright. */
  scope: 'topic' | 'global' | 'hard';
}
