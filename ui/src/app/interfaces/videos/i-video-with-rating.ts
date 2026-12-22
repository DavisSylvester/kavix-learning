import type { IVideo } from './i-video';

export interface IVideoWithRating extends IVideo {
  rating: number | null;
}
