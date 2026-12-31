import type { IFoundVideo } from './i-found-video.mjs';
import type { ISubscription } from './i-subscription.mjs';

/**
 * A user's own YouTube account (OAuth), as opposed to the API-key search client. Every call names the user
 * whose stored token it uses, and throws NotConnectedError when that user has none.
 */
export interface IYouTubeUserClient {
  listSubscriptions(userId: string): Promise<ISubscription[]>;
  /** Uploads published at or after `since` by the given channels. */
  listUploads(userId: string, subscriptions: ISubscription[], since: Date): Promise<IFoundVideo[]>;
  /** Deletes the subscription to a channel. False when the user is not subscribed to it. */
  unsubscribe(userId: string, channelId: string): Promise<boolean>;
  /** Creates a private playlist. */
  createPlaylist(userId: string, title: string): Promise<{ playlistId: string }>;
  addToPlaylist(userId: string, playlistId: string, videoId: string): Promise<void>;
}
