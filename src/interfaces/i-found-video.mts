/** A video as found on YouTube, before ranking. */
export interface IFoundVideo {
  videoId: string;
  title: string;
  description: string;
  channelId: string | null;
  channelTitle: string | null;
  publishedAt: string;
  thumbnailUrl: string | null;
  url: string;
  queryText: string;
  isShort: boolean;
  defaultLanguage: string;
  /** Length in seconds when known. */
  durationSeconds?: number | null;
}
