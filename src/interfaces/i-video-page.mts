import type { Video } from '../types/index.mjs';

/** One page of videos plus the total match count. */
export interface IVideoPage {
  videos: Video[];
  total: number;
}
