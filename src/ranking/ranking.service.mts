import type { RankerName, RankResult } from '../types/index.mjs';
import type { IRankInput, IRankingHints, IRankingSession, IVideoRanker } from '../interfaces/index.mjs';
import { RankerUnavailableError } from '../errors/index.mjs';
import { logger } from '../config/logger.mjs';

/** Starts ranking sessions: the local AI server first, Claude only when the local server can't be reached. */
export class RankingService {

  public constructor(
    private readonly local: IVideoRanker,
    private readonly fallback: IVideoRanker | null,
  ) {}

  public async startSession(): Promise<IRankingSession> {
    const localUp = await this.local.isAvailable();
    if (localUp || !this.fallback) {
      return new FallbackSession(this.local, this.fallback, localUp ? null : 'local AI server unreachable; no fallback configured');
    }
    logger.warn('Local AI server unreachable at run start; ranking this run with the fallback', { fallback: this.fallback.name });
    return new FallbackSession(this.fallback, null, 'local AI server unreachable at run start');
  }
}

/** Ranks batch by batch; on the first "unavailable" error from the primary it switches to the fallback for the rest of the run. */
class FallbackSession implements IRankingSession {

  private current: IVideoRanker;
  private switchNote: string | null;

  public constructor(
    primary: IVideoRanker,
    private readonly fallback: IVideoRanker | null,
    initialNote: string | null,
  ) {
    this.current = primary;
    this.switchNote = initialNote;
  }

  public get provider(): RankerName {
    return this.current.name;
  }

  public get note(): string | null {
    return this.switchNote;
  }

  public async rankBatch(inputs: IRankInput[], hints: IRankingHints): Promise<RankResult[]> {
    try {
      return await this.withOneRetry(inputs, hints);
    } catch (err: unknown) {
      if (err instanceof RankerUnavailableError && this.fallback && this.current !== this.fallback) {
        logger.warn('Ranker became unavailable mid-run; switching to fallback', { from: this.current.name, to: this.fallback.name, reason: err.message });
        this.switchNote = `switched from ${this.current.name} mid-run: ${err.message}`;
        this.current = this.fallback;
        return this.withOneRetry(inputs, hints);
      }
      throw err;
    }
  }

  /** A reachable server that answers badly gets one more try with the same provider; it does not trigger the fallback. */
  private async withOneRetry(inputs: IRankInput[], hints: IRankingHints): Promise<RankResult[]> {
    try {
      return await this.current.rankBatch(inputs, hints);
    } catch (err: unknown) {
      if (err instanceof RankerUnavailableError) throw err;
      logger.warn('Ranker reply invalid; retrying once', { ranker: this.current.name, err: err instanceof Error ? err.message : String(err) });
      return this.current.rankBatch(inputs, hints);
    }
  }
}
