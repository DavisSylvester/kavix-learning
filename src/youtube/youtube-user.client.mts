import { auth as googleAuth, youtube, type youtube_v3 } from '@googleapis/youtube';
import type { IFoundVideo, ISubscription, IYouTubeUserClient } from '../interfaces/index.mjs';
import { youtubeTokenId, type OAuthTokensRepository } from '../repository/oauth-tokens.repository.mjs';
import { NotConnectedError } from '../errors/index.mjs';
import { logger } from '../config/logger.mjs';
import { decodeEntities, parseIsoDurationSeconds } from './youtube-search.client.mjs';

const CHANNEL_BATCH: number = 10;
const UPLOADS_PER_CHANNEL: number = 10;

/** Each user's YouTube account through Google OAuth (one refresh token per user, stored in MongoDB). */
export class YouTubeUserClient implements IYouTubeUserClient {

  public constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
    private readonly redirectUri: string,
    private readonly tokens: OAuthTokensRepository,
  ) {}

  public async listSubscriptions(userId: string): Promise<ISubscription[]> {
    const youtube = await this.youtube(userId);
    const subs: ISubscription[] = [];
    let pageToken: string | undefined = undefined;
    do {
      const res: { data: youtube_v3.Schema$SubscriptionListResponse } = await youtube.subscriptions.list({ part: ['snippet'], mine: true, maxResults: 50, pageToken });
      for (const item of res.data.items ?? []) {
        const channelId = item.snippet?.resourceId?.channelId;
        const channelTitle = item.snippet?.title;
        if (!channelId || !channelTitle) continue;
        // A channel's uploads playlist id is its channel id with the "UC" prefix replaced by "UU".
        subs.push({ channelId, channelTitle, uploadsPlaylistId: `UU${channelId.slice(2)}` });
      }
      pageToken = res.data.nextPageToken ?? undefined;
    } while (pageToken);
    logger.info('Fetched YouTube subscriptions', { count: subs.length });
    return subs;
  }

  public async listUploads(userId: string, subscriptions: ISubscription[], since: Date): Promise<IFoundVideo[]> {
    const youtube = await this.youtube(userId);
    const found: IFoundVideo[] = [];
    for (let i = 0; i < subscriptions.length; i += CHANNEL_BATCH) {
      const batch = subscriptions.slice(i, i + CHANNEL_BATCH);
      const results = await Promise.all(batch.map((s) => this.channelUploads(youtube, s, since)));
      for (const r of results) found.push(...r);
    }
    return found;
  }

  public async unsubscribe(userId: string, channelId: string): Promise<boolean> {
    const youtube = await this.youtube(userId);
    const res = await youtube.subscriptions.list({ part: ['snippet'], mine: true, forChannelId: channelId });
    const id = res.data.items?.[0]?.id;
    if (!id) return false;
    await youtube.subscriptions.delete({ id });
    logger.info('Unsubscribed from channel', { channelId });
    return true;
  }

  public async createPlaylist(userId: string, title: string): Promise<{ playlistId: string }> {
    const youtube = await this.youtube(userId);
    const res = await youtube.playlists.insert({
      part: ['snippet', 'status'],
      requestBody: { snippet: { title, description: 'Created by Kavix Learning' }, status: { privacyStatus: 'private' } },
    });
    const playlistId = res.data.id;
    if (!playlistId) throw new Error('YouTube did not return a playlist id');
    return { playlistId };
  }

  public async addToPlaylist(userId: string, playlistId: string, videoId: string): Promise<void> {
    const youtube = await this.youtube(userId);
    await youtube.playlistItems.insert({
      part: ['snippet'],
      requestBody: { snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId } } },
    });
  }

  private async youtube(userId: string): Promise<youtube_v3.Youtube> {
    const token = await this.tokens.get(youtubeTokenId(userId));
    if (!token) throw new NotConnectedError();
    const auth = new googleAuth.OAuth2(this.clientId, this.clientSecret, this.redirectUri);
    auth.setCredentials({ refresh_token: token.refreshToken });
    return youtube({ version: 'v3', auth });
  }

  private async channelUploads(youtube: youtube_v3.Youtube, sub: ISubscription, since: Date): Promise<IFoundVideo[]> {
    try {
      const res = await youtube.playlistItems.list({ part: ['snippet', 'contentDetails'], playlistId: sub.uploadsPlaylistId, maxResults: UPLOADS_PER_CHANNEL });
      const recent = (res.data.items ?? []).filter((item) => {
        const published = item.contentDetails?.videoPublishedAt ?? item.snippet?.publishedAt;
        return Boolean(item.contentDetails?.videoId) && Boolean(published) && new Date(published ?? 0).getTime() >= since.getTime();
      });
      if (recent.length === 0) return [];
      const ids = recent.map((r) => r.contentDetails?.videoId).filter((v): v is string => typeof v === 'string');
      const details = await youtube.videos.list({ part: ['contentDetails', 'snippet'], id: ids });
      const out: IFoundVideo[] = [];
      for (const d of details.data.items ?? []) {
        if (!d.id || !d.snippet) continue;
        const secs = parseIsoDurationSeconds(d.contentDetails?.duration ?? '');
        out.push({
          videoId: d.id,
          title: decodeEntities(d.snippet.title ?? 'Untitled'),
          description: decodeEntities(d.snippet.description ?? ''),
          channelId: d.snippet.channelId ?? sub.channelId,
          channelTitle: d.snippet.channelTitle ?? sub.channelTitle,
          publishedAt: d.snippet.publishedAt ?? new Date().toISOString(),
          thumbnailUrl: d.snippet.thumbnails?.medium?.url ?? d.snippet.thumbnails?.default?.url ?? null,
          url: `https://www.youtube.com/watch?v=${d.id}`,
          queryText: '',
          isShort: secs > 0 && secs <= 60,
          durationSeconds: secs > 0 ? secs : null,
          defaultLanguage: (d.snippet.defaultAudioLanguage ?? d.snippet.defaultLanguage ?? '').toLowerCase(),
        });
      }
      return out;
    } catch (err: unknown) {
      logger.warn('Could not fetch uploads for channel', { channel: sub.channelTitle, err: err instanceof Error ? err.message : String(err) });
      return [];
    }
  }
}
