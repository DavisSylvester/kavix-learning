/** Minimal video shape the queue needs; satisfied by IVideo and IQueueItem. */
export interface IQueueable {
  videoId: string;
  title: string;
  channelTitle: string | null;
  thumbnailUrl: string | null;
}
