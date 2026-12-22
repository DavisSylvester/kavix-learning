export interface IQueueItem {
  id: string;
  userId: string;
  videoId: string;
  title: string;
  channelTitle: string | null;
  thumbnailUrl: string | null;
  position: number;
  addedAt: string;
}
