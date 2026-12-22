import type { IRun } from '../runs/i-run';

export interface ISubscriptionStatus {
  connected: boolean;
  channelCount: number | null;
  lastRun: IRun | null;
}
