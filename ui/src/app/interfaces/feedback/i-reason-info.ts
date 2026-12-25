export type Verdict = 'up' | 'down';

/** One reason chip, as `GET /v1/feedback/reasons` describes it. */
export interface IReasonInfo {
  id: string;
  label: string;
  verdict: Verdict;
  group: 'content' | 'style' | 'format' | 'hard' | 'like';
  scope: 'topic' | 'global' | 'hard';
}
