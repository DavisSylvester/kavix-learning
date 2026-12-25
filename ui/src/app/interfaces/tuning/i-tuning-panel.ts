import type { IBetterPick } from './i-better-pick';
import type { ITopicProfile } from './i-topic-profile';

/** `GET /v1/topics/:id/tuning`. Later phases add suggestions and the tune prompt. */
export interface ITuningPanel {
  topicId: string;
  profile: ITopicProfile | null;
  betterPicks: IBetterPick[];
  refine: { refinesToday: number; cap: number; allowed: boolean; reason: string | null };
}
