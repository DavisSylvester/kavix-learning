import type { IRunVideoDetail } from './i-run-video-detail';

export interface IRunVideosResponse {
  videos: IRunVideoDetail[];
  total: number;
}
