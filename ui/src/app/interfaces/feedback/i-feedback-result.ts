import type { Verdict } from './i-reason-info';

/** Reply of `POST /v1/feedback`. Later phases add fields (tune prompt, refine status). */
export interface IFeedbackResult {
  feedback: { videoId: string; verdict: Verdict; reasons: string[]; topicId: string | null };
  hidden: boolean;
  tunePrompt?: boolean;
}
