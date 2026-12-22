import type { IVideoWithRating } from './i-video-with-rating';

export interface IVideosResponse {
  videos: IVideoWithRating[];
  total: number;
  page: number;
  pageSize: number;
}
