import type { VideoSource } from './i-video';

export interface IVideoQuery {
  page: number;
  pageSize: number;
  date?: string;
  englishOnly: boolean;
  isShort?: boolean;
  topicId?: string;
  source?: VideoSource;
  category?: string;
  publishedWithinDays?: number;
}
