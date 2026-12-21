import type { IRun } from '../runs/i-run';
import type { ITopic } from './i-topic';

export interface ITopicWithStats extends ITopic {
  videoCount: number;
  lastRun: IRun | null;
}
