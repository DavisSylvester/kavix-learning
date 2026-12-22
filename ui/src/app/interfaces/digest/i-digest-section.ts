import type { IRunVideoDetail } from '../runs/i-run-video-detail';

export interface IDigestSection {
  category: string;
  videos: IRunVideoDetail[];
}
