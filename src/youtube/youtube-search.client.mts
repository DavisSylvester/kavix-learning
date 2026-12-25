import { youtube, type youtube_v3 } from '@googleapis/youtube';
import type { IFoundVideo, IQuotaMeter, ISearchOptions, IVideoSearch } from '../interfaces/index.mjs';
import { logger } from '../config/logger.mjs';

const PAGES: number = 2;
const PAGE_SIZE: number = 25;

/** YouTube Data API search (API key). Results are filtered again on our side so nothing older than `publishedAfter` gets through. */
export class YouTubeSearchClient implements IVideoSearch {

  private readonly youtube: youtube_v3.Youtube;

  public constructor(apiKey: string, private readonly meter: IQuotaMeter | null = null) {
    this.youtube = youtube({ version: 'v3', auth: apiKey });
  }

  public async search(queryText: string, publishedAfter: Date, options: ISearchOptions = {}): Promise<IFoundVideo[]> {
    const found: IFoundVideo[] = [];
    let pageToken: string | undefined = undefined;
    const pages = Math.max(1, Math.min(PAGES, options.maxPages ?? PAGES));

    for (let page = 0; page < pages; page++) {
      const res: { data: youtube_v3.Schema$SearchListResponse } = await this.youtube.search.list({
        part: ['snippet'],
        q: queryText,
        type: ['video'],
        order: 'date',
        maxResults: PAGE_SIZE,
        publishedAfter: publishedAfter.toISOString(),
        pageToken,
        relevanceLanguage: 'en',
      });
      await this.spend(100);
      for (const item of res.data.items ?? []) {
        const video = toFoundVideo(item, queryText);
        if (video) found.push(video);
      }
      pageToken = res.data.nextPageToken ?? undefined;
      if (!pageToken) break;
    }

    const recent = found.filter((v) => new Date(v.publishedAt).getTime() >= publishedAfter.getTime());
    if (recent.length < found.length) {
      logger.warn('Dropped videos older than publishedAfter', { queryText, dropped: found.length - recent.length });
    }
    if (recent.length === 0) return recent;

    const details = await this.fetchDetails(recent.map((v) => v.videoId));
    return recent.map((v) => {
      const d = details.get(v.videoId);
      const byTag = /#shorts?\b/i.test(`${v.title} ${v.description}`);
      return { ...v, isShort: (d?.isShort ?? false) || byTag, defaultLanguage: d?.defaultLanguage ?? '', durationSeconds: d?.durationSeconds ?? null };
    });
  }

  private async fetchDetails(videoIds: string[]): Promise<Map<string, { isShort: boolean; defaultLanguage: string; durationSeconds: number | null }>> {
    const result = new Map<string, { isShort: boolean; defaultLanguage: string; durationSeconds: number | null }>();
    for (let i = 0; i < videoIds.length; i += 50) {
      const batch = videoIds.slice(i, i + 50);
      try {
        const res = await this.youtube.videos.list({ part: ['contentDetails', 'snippet'], id: batch });
        await this.spend(1);
        for (const item of res.data.items ?? []) {
          if (!item.id) continue;
          const secs = parseIsoDurationSeconds(item.contentDetails?.duration ?? '');
          const lang = (item.snippet?.defaultAudioLanguage ?? item.snippet?.defaultLanguage ?? '').toLowerCase();
          result.set(item.id, { isShort: secs > 0 && secs <= 60, defaultLanguage: lang, durationSeconds: secs > 0 ? secs : null });
        }
      } catch (err: unknown) {
        logger.warn('YouTube video details batch failed', { err: err instanceof Error ? err.message : String(err) });
      }
    }
    return result;
  }

  private async spend(units: number): Promise<void> {
    try {
      await this.meter?.record(units);
    } catch (err: unknown) {
      logger.warn('Could not record YouTube quota use', { err: err instanceof Error ? err.message : String(err) });
    }
  }
}

function toFoundVideo(item: youtube_v3.Schema$SearchResult, queryText: string): IFoundVideo | null {
  const videoId = item.id?.videoId;
  const s = item.snippet;
  if (!videoId || !s?.publishedAt || !s.title) return null;
  return {
    videoId,
    title: decodeEntities(s.title),
    description: decodeEntities(s.description ?? ''),
    channelId: s.channelId ?? null,
    channelTitle: s.channelTitle ?? null,
    publishedAt: s.publishedAt,
    thumbnailUrl: s.thumbnails?.medium?.url ?? s.thumbnails?.default?.url ?? null,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    queryText,
    isShort: false,
    defaultLanguage: '',
  };
}

export function parseIsoDurationSeconds(duration: string): number {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(duration);
  if (!m) return 0;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

/** The search API returns HTML-escaped titles ("&amp;", "&#39;"). */
export function decodeEntities(s: string): string {
  return s
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>');
}
