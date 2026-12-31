import type { IGoogleOAuth, IYouTubeUserClient } from '../interfaces/index.mjs';
import type { Run } from '../types/index.mjs';
import { youtubeTokenId, type OAuthTokensRepository } from '../repository/oauth-tokens.repository.mjs';
import type { RunsRepository } from '../repository/runs.repository.mjs';
import type { QueueRepository } from '../repository/queue.repository.mjs';
import type { OAuthStateSigner } from '../auth/oauth-state-signer.mjs';
import { NotConnectedError } from '../errors/index.mjs';
import { logger } from '../config/logger.mjs';

const CHANNEL_COUNT_TTL_MS: number = 10 * 60 * 1000;

export type CallbackResult = 'connected' | 'invalid-state' | 'no-refresh-token' | 'failed';

/** Each user's YouTube account: connecting it (Google OAuth), unsubscribing and turning the queue into a playlist. */
export class YouTubeAccountService {

  private readonly cachedCounts: Map<string, { value: number; at: number }> = new Map();

  public constructor(
    private readonly tokens: OAuthTokensRepository,
    private readonly oauth: IGoogleOAuth,
    private readonly client: IYouTubeUserClient,
    private readonly signer: OAuthStateSigner,
    private readonly runs: RunsRepository,
    private readonly queue: QueueRepository,
  ) {}

  public connectUrl(userId: string): string {
    return this.oauth.buildAuthUrl(this.signer.create(userId));
  }

  public async handleCallback(code: string, state: string): Promise<CallbackResult> {
    const userId = this.signer.verify(state);
    if (!userId) return 'invalid-state';
    try {
      const { refreshToken, scope } = await this.oauth.exchangeCode(code);
      if (!refreshToken) return 'no-refresh-token';
      await this.tokens.save(youtubeTokenId(userId), refreshToken, scope);
      this.cachedCounts.delete(userId);
      logger.info('YouTube account connected', { scope });
      return 'connected';
    } catch (err: unknown) {
      logger.error('Google OAuth code exchange failed', { err: err instanceof Error ? err.message : String(err) });
      return 'failed';
    }
  }

  public async status(userId: string): Promise<{ connected: boolean; channelCount: number | null; lastRun: Run | null }> {
    const connected = (await this.tokens.get(youtubeTokenId(userId))) !== null;
    const lastRun = await this.runs.latestOfSource(userId, 'subscription', false);
    if (!connected) return { connected, channelCount: null, lastRun };
    return { connected, channelCount: await this.channelCount(userId), lastRun };
  }

  /** Unsubscribes the user from a channel. False when they are not subscribed to it. */
  public async unsubscribe(userId: string, channelId: string): Promise<boolean> {
    await this.requireConnected(userId);
    const removed = await this.client.unsubscribe(userId, channelId);
    if (removed) this.cachedCounts.delete(userId);
    return removed;
  }

  /** Creates a private playlist from the user's queue, in queue order. Null when the queue is empty. */
  public async createPlaylist(userId: string, title: string | null): Promise<{ playlistId: string; url: string; added: number } | null> {
    await this.requireConnected(userId);
    const items = await this.queue.list(userId);
    if (items.length === 0) return null;
    const { playlistId } = await this.client.createPlaylist(userId, title ?? `Kavix Learning ${new Date().toISOString().slice(0, 10)}`);
    let added = 0;
    for (const item of items) {
      try {
        await this.client.addToPlaylist(userId, playlistId, item.videoId);
        added++;
      } catch (err: unknown) {
        logger.warn('Could not add video to playlist', { videoId: item.videoId, err: err instanceof Error ? err.message : String(err) });
      }
    }
    return { playlistId, url: `https://www.youtube.com/playlist?list=${playlistId}`, added };
  }

  private async requireConnected(userId: string): Promise<void> {
    if ((await this.tokens.get(youtubeTokenId(userId))) === null) throw new NotConnectedError();
  }

  private async channelCount(userId: string): Promise<number | null> {
    const cached = this.cachedCounts.get(userId);
    if (cached && Date.now() - cached.at < CHANNEL_COUNT_TTL_MS) return cached.value;
    try {
      const value = (await this.client.listSubscriptions(userId)).length;
      this.cachedCounts.set(userId, { value, at: Date.now() });
      return value;
    } catch (err: unknown) {
      logger.warn('Could not count subscriptions', { err: err instanceof Error ? err.message : String(err) });
      return null;
    }
  }
}
