import type { IVideo } from '../videos/i-video';

export interface IRunVideoDetail extends IVideo {
  runId: string;
  topicId: string | null;
  queryText: string;
  ruleScore: number;
  llmScore: number;
  finalScore: number;
  reason: string | null;
  summary: string | null;
  tags: string[];
  includedInEmail: boolean;
  rankPosition: number | null;
}
