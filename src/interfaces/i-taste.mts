import type { PatternKey } from '../types/index.mjs';

/** One user's learned taste, already narrowed to what applies in one place (everywhere + one topic). */
export interface ITaste {
  /** Channels the user hid ("Not this channel"). */
  blockedChannels: Set<string>;
  /** Videos the user has already seen. */
  seenVideos: Set<string>;
  /** Channel weights, -1..1. */
  channelWeights: Map<string, number>;
  /** Title-pattern weights, -1..1 (negative = dislikes that kind of video). */
  patternWeights: Map<PatternKey, number>;
  /** Videos longer than this are scored down. Null = no learned limit. */
  durationCapSeconds: number | null;
}
