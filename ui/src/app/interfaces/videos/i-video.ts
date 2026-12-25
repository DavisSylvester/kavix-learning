export type VideoSource = 'topic' | 'subscription';

export interface IVideo {
  videoId: string;
  title: string;
  description: string;
  channelId: string | null;
  channelTitle: string | null;
  publishedAt: string;
  url: string;
  thumbnailUrl: string | null;
  firstSeenAt: string;
  isShort: boolean;
  defaultLanguage: string;
  source: VideoSource;
  parentCategory: string | null;
  subCategory: string | null;
  durationSeconds?: number | null;
}
