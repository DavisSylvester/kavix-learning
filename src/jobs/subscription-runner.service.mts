import { randomUUID } from 'node:crypto';
import type { IFoundVideo, IRankingHints, ISubscriptionRunnerDeps, ITasteVideo } from '../interfaces/index.mjs';
import { isHidden, tasteAdjustment } from '../feedback/taste.mjs';
import { logger } from '../config/logger.mjs';
import { saveDigestReport } from '../digest/report-writer.mjs';
import { youtubeTokenId } from '../repository/oauth-tokens.repository.mjs';
import { deliversExternally } from './topic-runner.service.mjs';

const DAY_MS: number = 24 * 3600 * 1000;
/** Never look further back than this, even if the last successful run was long ago. */
const MAX_LOOKBACK_DAYS: number = 7;
const RANK_BATCH: number = 20;
const TOP_PER_CATEGORY: number = 5;
const PREF_WEIGHT: number = 0.4;
const LLM_WEIGHT: number = 0.6;

type Scored = { video: IFoundVideo; category: string; finalScore: number; summary: string; reason: string };

/** Fetches new uploads from one user's YouTube subscriptions, ranks and categorizes them for that user, stores them and sends the digest. */
export class SubscriptionRunnerService {

  public constructor(private readonly deps: ISubscriptionRunnerDeps) {}

  public async isConnected(userId: string): Promise<boolean> {
    return (await this.deps.tokens.get(youtubeTokenId(userId))) !== null;
  }

  /** The oldest publish date a run looks at: the last successful run (first run: 24 hours), at most 7 days back. */
  public publishedAfterFor(lastSuccess: Date | null, now: Date): Date {
    const floor = new Date(now.getTime() - MAX_LOOKBACK_DAYS * DAY_MS);
    const from = lastSuccess ?? new Date(now.getTime() - DAY_MS);
    return from.getTime() < floor.getTime() ? floor : from;
  }

  /** Starts a run and returns its id; the work continues in the background. Null when YouTube is not connected. */
  public async start(userId: string): Promise<{ runId: string } | null> {
    const prepared = await this.prepare(userId);
    if (!prepared) return null;
    const { runId, publishedAfter } = prepared;
    try {
      await this.deps.dispatcher.dispatch(
        { type: 'subscription', runId, userId, publishedAfter: publishedAfter.toISOString() },
        async (): Promise<void> => this.execute(runId, userId, publishedAfter),
      );
    } catch (err: unknown) {
      const message: string = err instanceof Error ? err.message : String(err);
      logger.error('Could not start subscription run', { runId, err: message });
      await this.deps.runs.finish(runId, {
        status: 'failed', discoveredCount: 0, shortlistedCount: 0, emailedCount: 0, ranker: null, rankerNote: null, htmlPath: null, error: message,
      });
    }
    return { runId };
  }

  /** Runs a run that `start()` already recorded (the worker side). */
  public async runPrepared(runId: string, userId: string, publishedAfter: Date): Promise<void> {
    await this.execute(runId, userId, publishedAfter);
  }

  /** Runs one user's subscriptions to completion (daily job). Null when they have not connected YouTube. */
  public async runNow(userId: string): Promise<string | null> {
    const prepared = await this.prepare(userId);
    if (!prepared) return null;
    await this.execute(prepared.runId, userId, prepared.publishedAfter);
    return prepared.runId;
  }

  /** Users who have connected YouTube. */
  public async connectedUsers(): Promise<string[]> {
    return this.deps.tokens.youtubeUsers();
  }

  private async prepare(userId: string): Promise<{ runId: string; publishedAfter: Date } | null> {
    if (!(await this.isConnected(userId))) return null;
    const runId = randomUUID();
    const now = (this.deps.now ?? ((): Date => new Date()))();
    const publishedAfter = this.publishedAfterFor(await this.deps.runs.lastSuccessFinishedAt(userId, 'subscription', null), now);
    await this.deps.runs.start({ _id: runId, ownerId: userId, source: 'subscription', topicId: null, topicName: null, publishedAfter });
    return { runId, publishedAfter };
  }

  private async execute(runId: string, userId: string, publishedAfter: Date): Promise<void> {
    const { client, videos, runs, ranking, overrides, preferences } = this.deps;
    logger.info('Subscription run started', { runId, publishedAfter: publishedAfter.toISOString() });
    try {
      const subs = await client.listSubscriptions(userId);
      const uploads = await client.listUploads(userId, subs, publishedAfter);
      const blocked = await this.deps.exclusions.current(userId);
      const shorts = await overrides.shorts(userId);
      const categoryOverrides = await overrides.categoryByVideo(userId);

      const found: IFoundVideo[] = [];
      for (const v of uploads) {
        if (blocked.videoIds.includes(v.videoId) || (v.channelId !== null && blocked.channelIds.includes(v.channelId))) continue;
        const isShort = v.isShort || shorts.videoIds.has(v.videoId) || (v.channelTitle !== null && shorts.channelTitles.has(v.channelTitle));
        found.push({ ...v, isShort });
      }
      for (const v of found) {
        await videos.upsertFound(v, 'subscription');
        await runs.attachVideo(runId, userId, null, v.videoId, '');
      }

      // Shorts are stored but not ranked or emailed.
      const taste = await this.deps.taste.load(userId, null);
      const candidates = found.filter((v) => !v.isShort && !isHidden(tasteVideoOf(v), taste));
      const channelPrefs = await preferences.scoreMap(userId, 'channel', null);
      const categoryPrefs = await preferences.scoreMap(userId, 'category', null);
      const hints: IRankingHints = { knownCategories: await videos.listCategories(), channelCategoryHints: await overrides.channelCategoryHints(userId) };
      const session = await ranking.startSession();
      const scored: Scored[] = [];

      for (let i = 0; i < candidates.length; i += RANK_BATCH) {
        const batch = candidates.slice(i, i + RANK_BATCH);
        const results = await session.rankBatch(
          batch.map((v) => ({ videoId: v.videoId, title: v.title, description: v.description, channelTitle: v.channelTitle, searchContext: '' })),
          hints,
        );
        const byId = new Map(results.map((r) => [r.videoId, r]));
        for (const v of batch) {
          const r = byId.get(v.videoId);
          if (!r) continue;
          if (!r.isEnglish) {
            logger.info('Rejected non-English video', { title: v.title });
            continue;
          }
          const override = categoryOverrides.get(v.videoId);
          const parentCategory = override?.parentCategory ?? (r.parentCategory || 'Uncategorized');
          const subCategory = override ? override.subCategory : (r.subCategory || null);
          const channelPref = channelPrefs.get(v.channelId ?? '') ?? 0;
          const categoryPref = categoryPrefs.get(parentCategory) ?? 0;
          const ruleScore = 5 + 5 * Math.max(-1, Math.min(1, 0.6 * channelPref + 0.4 * categoryPref)) + tasteAdjustment(tasteVideoOf(v), taste);
          const finalScore = ruleScore * PREF_WEIGHT + r.relevanceScore * LLM_WEIGHT;
          await runs.scoreVideo(runId, v.videoId, { ruleScore, llmScore: r.relevanceScore, finalScore, reason: r.reason, summary: r.summary, tags: r.tags });
          await videos.setCategory(v.videoId, parentCategory, subCategory);
          scored.push({ video: v, category: parentCategory, finalScore, summary: r.summary, reason: r.reason });
        }
      }

      const top = this.pickTop(scored);
      for (const [index, s] of top.entries()) {
        await runs.markEmailed(runId, s.video.videoId, index + 1);
      }

      let htmlPath: string | null = null;
      if (top.length > 0) {
        const digest = this.deps.renderer.render({
          title: 'YouTube subscriptions digest',
          dateLabel: new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' }),
          topicId: null,
          videos: top.map((s) => ({ ...s.video, summary: s.summary, reason: s.reason, category: s.category })),
        });
        htmlPath = await saveDigestReport(this.deps.reportsDir, 'subscriptions.html', digest.html);
        const notifiers = deliversExternally(this.deps.ownerSub, userId) ? this.deps.notifiers : [];
        for (const n of notifiers) {
          try {
            await n.send('YouTube subscriptions digest', digest.html, digest.text);
          } catch (err: unknown) {
            logger.error('Digest delivery failed', { channel: n.channel, err: err instanceof Error ? err.message : String(err) });
          }
        }
      }

      await runs.finish(runId, {
        status: 'success',
        discoveredCount: found.length,
        shortlistedCount: candidates.length,
        emailedCount: top.length,
        ranker: candidates.length > 0 ? session.provider : null,
        rankerNote: session.note,
        htmlPath,
        error: null,
      });
      logger.info('Subscription run complete', { runId, found: found.length, emailed: top.length });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error('Subscription run failed', { runId, err: message });
      await runs.finish(runId, {
        status: 'failed', discoveredCount: 0, shortlistedCount: 0, emailedCount: 0, ranker: null, rankerNote: null, htmlPath: null, error: message,
      });
    }
  }

  /** Best videos per category, categories ordered by their best video, so the digest reads category by category. */
  private pickTop(scored: Scored[]): Scored[] {
    const byCategory = new Map<string, Scored[]>();
    for (const s of scored.sort((a, b) => b.finalScore - a.finalScore)) {
      byCategory.set(s.category, [...(byCategory.get(s.category) ?? []), s]);
    }
    return [...byCategory.values()].flatMap((list) => list.slice(0, TOP_PER_CATEGORY));
  }
}

function tasteVideoOf(v: IFoundVideo): ITasteVideo {
  return { videoId: v.videoId, title: v.title, channelId: v.channelId, isShort: v.isShort, durationSeconds: v.durationSeconds ?? null };
}
