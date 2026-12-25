/** The fields of a video the taste rules look at. */
export interface ITasteVideo {
  videoId: string;
  title: string;
  channelId: string | null;
  isShort: boolean;
  durationSeconds: number | null;
}
