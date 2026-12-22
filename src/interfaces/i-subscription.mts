/** One YouTube channel the user subscribes to. */
export interface ISubscription {
  channelId: string;
  channelTitle: string;
  /** The channel's "uploads" playlist id (UU...). */
  uploadsPlaylistId: string;
}
