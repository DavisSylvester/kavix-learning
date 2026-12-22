export type RunStatus = 'running' | 'success' | 'failed';
export type RunSource = 'topic' | 'subscription';
export type RunRanker = 'local' | 'claude';

export interface IRun {
  id: string;
  source: RunSource;
  topicId: string | null;
  topicName: string | null;
  startedAt: string;
  finishedAt: string | null;
  status: RunStatus;
  discoveredCount: number;
  shortlistedCount: number;
  emailedCount: number;
  publishedAfter: string | null;
  ranker: RunRanker | null;
  rankerNote: string | null;
  htmlPath: string | null;
  error: string | null;
}
