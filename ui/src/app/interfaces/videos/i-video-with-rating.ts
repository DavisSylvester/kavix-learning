import type { IVideo } from './i-video';
import type { Verdict } from '../feedback/i-reason-info';

export interface IVideoWithRating extends IVideo {
  /** Legacy 1-5 star rating (read-only history). */
  rating: number | null;
  /** The caller's thumbs verdict and chips. */
  verdict: Verdict | null;
  reasons: string[];
}
