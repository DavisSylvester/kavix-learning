import type { IFoundVideo } from './i-found-video.mjs';
import type { ISubscription } from './i-subscription.mjs';

/** The user's own YouTube account (OAuth), as opposed to the API-key search client. Throws NotConnectedError when no token is stored. */
export interface IYouTubeUserClient {
  listSubscriptions(): Promise<ISubscription[]>;
  /** Uploads published at or after `since` by the given channels. */
  listUploads(subscriptions: ISubscription[], since: Date): Promise<IFoundVideo[]>;
  /** Deletes the subscription to a channel. False when the user is not subscribed to it. */
  unsubscribe(channelId: string): Promise<boolean>;
  /** Creates a private playlist. */
  createPlaylist(title: string): Promise<{ playlistId: string }>;
  addToPlaylist(playlistId: string, videoId: string): Promise<void>;
}
