import type { RankerName, RankResult } from '../types/index.mjs';
import type { IRankInput } from './i-rank-input.mjs';
import type { IRankingHints } from './i-ranking-hints.mjs';

/** A model that scores and categorizes a batch of videos. */
export interface IVideoRanker {
  readonly name: RankerName;
  /** Quick reachability check (short timeout). */
  isAvailable(): Promise<boolean>;
  rankBatch(inputs: IRankInput[], hints: IRankingHints): Promise<RankResult[]>;
}
