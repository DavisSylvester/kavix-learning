import type { IGoogleOAuth, IYouTubeUserClient } from '../interfaces/index.mjs';
import type { Run } from '../types/index.mjs';
import type { OAuthTokensRepository } from '../repository/oauth-tokens.repository.mjs';
import type { RunsRepository } from '../repository/runs.repository.mjs';
import type { QueueRepository } from '../repository/queue.repository.mjs';
import type { OAuthStateSigner } from '../auth/oauth-state-signer.mjs';
import { NotConnectedError } from '../errors/index.mjs';
import { logger } from '../config/logger.mjs';

const CHANNEL_COUNT_TTL_MS: number = 10 * 60 * 1000;

export type CallbackResult = 'connected' | 'invalid-state' | 'no-refresh-token' | 'failed';

/** The user's YouTube account: connecting it (Google OAuth), unsubscribing and turning the queue into a playlist. */
export class YouTubeAccountService {

  private cachedCount: { value: number; at: number } | null = null;

  public constructor(
    private readonly tokens: OAuthTokensRepository,
    private readonly oauth: IGoogleOAuth,
    private readonly client: IYouTubeUserClient,
    private readonly signer: OAuthStateSigner,
    private readonly runs: RunsRepository,
    private readonly queue: QueueRepository,
  ) {}

  public connectUrl(): string {
    return this.oauth.buildAuthUrl(this.signer.create());
  }

  public async handleCallback(code: string, state: string): Promise<CallbackResult> {
    if (!this.signer.verify(state)) return 'invalid-state';
    try {
      const { refreshToken, scope } = await this.oauth.exchangeCode(code);
      if (!refreshToken) return 'no-refresh-token';
      await this.tokens.save('youtube', refreshToken, scope);
      this.cachedCount = null;
      logger.info('YouTube account connected', { scope });
      return 'connected';
    } catch (err: unknown) {
      logger.error('Google OAuth code exchange failed', { err: err instanceof Error ? err.message : String(err) });
      return 'failed';
    }
  }

  public async status(): Promise<{ connected: boolean; channelCount: number | null; lastRun: Run | null }> {
    const connected = (await this.tokens.get('youtube')) !== null;
    const lastRun = await this.runs.latestOfSource('subscription', false);
    if (!connected) return { connected, channelCount: null, lastRun };
    return { connected, channelCount: await this.channelCount(), lastRun };
  }

  /** Unsubscribes from a channel. False when the user is not subscribed to it. */
  public async unsubscribe(channelId: string): Promise<boolean> {
    await this.requireConnected();
    const removed = await this.client.unsubscribe(channelId);
    if (removed) this.cachedCount = null;
    return removed;
  }

  /** Creates a private playlist from the user's queue, in queue order. Null when the queue is empty. */
  public async createPlaylist(userId: string, title: string | null): Promise<{ playlistId: string; url: string; added: number } | null> {
    await this.requireConnected();
    const items = await this.queue.list(userId);
    if (items.length === 0) return null;
    const { playlistId } = await this.client.createPlaylist(title ?? `Kavix Learning ${new Date().toISOString().slice(0, 10)}`);
    let added = 0;
    for (const item of items) {
      try {
        await this.client.addToPlaylist(playlistId, item.videoId);
        added++;
      } catch (err: unknown) {
        logger.warn('Could not add video to playlist', { videoId: item.videoId, err: err instanceof Error ? err.message : String(err) });
      }
    }
    return { playlistId, url: `https://www.youtube.com/playlist?list=${playlistId}`, added };
  }

  private async requireConnected(): Promise<void> {
    if ((await this.tokens.get('youtube')) === null) throw new NotConnectedError();
  }

  private async channelCount(): Promise<number | null> {
    if (this.cachedCount && Date.now() - this.cachedCount.at < CHANNEL_COUNT_TTL_MS) return this.cachedCount.value;
    try {
      const value = (await this.client.listSubscriptions()).length;
      this.cachedCount = { value, at: Date.now() };
      return value;
    } catch (err: unknown) {
      logger.warn('Could not count subscriptions', { err: err instanceof Error ? err.message : String(err) });
      return null;
    }
  }
}
