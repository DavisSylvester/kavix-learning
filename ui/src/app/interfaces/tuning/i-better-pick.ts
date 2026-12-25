import type { IVideo } from '../videos/i-video';

/** A video found by a refined search after a dislike. */
export interface IBetterPick extends IVideo {
  score: number;
  summary: string | null;
  reason: string | null;
  query: string;
  becauseOf: { videoId: string; title: string } | null;
  foundAt: string;
}
