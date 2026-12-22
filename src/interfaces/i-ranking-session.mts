import type { RankerName, RankResult } from '../types/index.mjs';
import type { IRankInput } from './i-rank-input.mjs';
import type { IRankingHints } from './i-ranking-hints.mjs';

/** One run's ranking: picks a provider up front and may switch to the fallback mid-run. */
export interface IRankingSession {
  /** The provider that ranked (the last one used, if it switched). */
  readonly provider: RankerName;
  /** Why the fallback was used, or null. */
  readonly note: string | null;
  rankBatch(inputs: IRankInput[], hints: IRankingHints): Promise<RankResult[]>;
}
