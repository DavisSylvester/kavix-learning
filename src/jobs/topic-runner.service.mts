import { randomUUID } from 'node:crypto';
import type { Topic } from '../types/index.mjs';
import type { IFoundVideo, IRankingHints, ITasteVideo, ITopicRunnerDeps } from '../interfaces/index.mjs';
import { scoreByRules } from '../ranking/rules.mjs';
import { isHidden, tasteAdjustment } from '../feedback/taste.mjs';
import { logger } from '../config/logger.mjs';
import { saveDigestReport } from '../digest/report-writer.mjs';

const DAY_MS: number = 24 * 3600 * 1000;
const RULE_SHORTLIST: number = 12;
const RANK_BATCH: number = 12;
const EMAIL_TOP: number = 6;
const RULE_WEIGHT: number = 0.55;
const LLM_WEIGHT: number = 0.45;

/** Searches YouTube for one topic, ranks what it finds, stores everything and sends the digest. */
export class TopicRunnerService {

  public constructor(private readonly deps: ITopicRunnerDeps) {}

  /**
   * The oldest publish date a run may search: never older than `maxAgeDays`,
   * and otherwise from the last successful run (first run: 1 day, or the full `maxAgeDays`).
   */
  public publishedAfterFor(topic: Topic, lastSuccess: Date | null, now: Date): Date {
    const floor = topic.maxAgeDays !== null ? new Date(now.getTime() - topic.maxAgeDays * DAY_MS) : null;
    if (lastSuccess) {
      return floor && floor.getTime() > lastSuccess.getTime() ? floor : lastSuccess;
    }
    return floor ?? new Date(now.getTime() - DAY_MS);
  }

  /**
   * The window for a search the user starts: the topic's whole `maxAgeDays` window, so asking for
   * "the last 365 days" always means that, even right after another run. Without a limit it behaves
   * like the daily job (since the last successful run).
   */
  public manualPublishedAfterFor(topic: Topic, lastSuccess: Date | null, now: Date): Date {
    if (topic.maxAgeDays !== null) return new Date(now.getTime() - topic.maxAgeDays * DAY_MS);
    return this.publishedAfterFor(topic, lastSuccess, now);
  }

  /** Starts a user-requested run and returns its id; the work continues in the background. */
  public async start(topicId: string): Promise<{ runId: string } | null> {
    const topic = await this.deps.topics.findById(topicId);
    if (!topic) return null;
    const runId = randomUUID();
    const now = (this.deps.now ?? (() => new Date()))();
    const publishedAfter = this.manualPublishedAfterFor(topic, await this.deps.runs.lastSuccessFinishedAt(topic.ownerId, 'topic', topic.id), now);
    await this.deps.runs.start({ _id: runId, ownerId: topic.ownerId, source: 'topic', topicId: topic.id, topicName: topic.name, publishedAfter });
    try {
      await this.deps.dispatcher.dispatch(
        { type: 'topic', runId, topicId: topic.id, publishedAfter: publishedAfter.toISOString() },
        async (): Promise<void> => this.execute(runId, topic, publishedAfter),
      );
    } catch (err: unknown) {
      const message: string = err instanceof Error ? err.message : String(err);
      logger.error('Could not start topic run', { runId, err: message });
      await this.deps.runs.finish(runId, {
        status: 'failed', discoveredCount: 0, shortlistedCount: 0, emailedCount: 0, ranker: null, rankerNote: null, htmlPath: null, error: message,
      });
    }
    return { runId };
  }

  /** Runs a run that `start()` already recorded (the worker side). False when the topic is gone. */
  public async runPrepared(runId: string, topicId: string, publishedAfter: Date): Promise<boolean> {
    const topic = await this.deps.topics.findById(topicId);
    if (!topic) {
      await this.deps.runs.finish(runId, {
        status: 'failed', discoveredCount: 0, shortlistedCount: 0, emailedCount: 0, ranker: null, rankerNote: null, htmlPath: null, error: 'Topic not found',
      });
      return false;
    }
    await this.execute(runId, topic, publishedAfter);
    return true;
  }

  /** Runs to completion (used by the daily job). */
  public async runNow(topic: Topic): Promise<string> {
    const runId = randomUUID();
    const now = (this.deps.now ?? (() => new Date()))();
    const publishedAfter = this.publishedAfterFor(topic, await this.deps.runs.lastSuccessFinishedAt(topic.ownerId, 'topic', topic.id), now);
    await this.deps.runs.start({ _id: runId, ownerId: topic.ownerId, source: 'topic', topicId: topic.id, topicName: topic.name, publishedAfter });
    await this.execute(runId, topic, publishedAfter);
    return runId;
  }

  private async execute(runId: string, topic: Topic, publishedAfter: Date): Promise<void> {
    const { videos, runs, ranking } = this.deps;
    logger.info('Run started', { runId, topic: topic.name, publishedAfter: publishedAfter.toISOString() });
    try {
      const found = await this.searchAll(topic, publishedAfter);
      for (const v of found) {
        await videos.upsertFound(v, 'topic');
        await runs.attachVideo(runId, topic.ownerId, topic.id, v.videoId, v.queryText);
      }

      // Ranking follows the taste of the user who owns the topic.
      const channelPrefs = await this.deps.preferences.scoreMap(topic.ownerId, 'channel', topic.id);
      const keywordPrefs = await this.deps.preferences.scoreMap(topic.ownerId, 'keyword', topic.id);
      const taste = await this.deps.taste.load(topic.ownerId || null, topic.id);
      const shortlist = found
        .filter((v) => !isHidden(tasteVideo(v), taste))
        .map((v) => ({
          video: v,
          ruleScore: scoreByRules({
            title: v.title,
            description: v.description,
            publishedAt: v.publishedAt,
            queryText: v.queryText,
            channelPreference: channelPrefs.get(v.channelId ?? '') ?? 0,
            keywordPreference: bestKeywordScore(v, keywordPrefs),
          }) + tasteAdjustment(tasteVideo(v), taste),
        }))
        .sort((a, b) => b.ruleScore - a.ruleScore)
        .slice(0, RULE_SHORTLIST);

      const session = await ranking.startSession();
      const profile = topic.ownerId ? await this.deps.profiles.get(topic.ownerId, topic.id) : null;
      const hints: IRankingHints = {
        knownCategories: await videos.listCategories(),
        channelCategoryHints: {},
        ...(profile && profile.version > 0 ? { taste: { wants: profile.wants, avoids: profile.avoids } } : {}),
      };
      const scored: { video: IFoundVideo; finalScore: number; summary: string; reason: string }[] = [];

      for (let i = 0; i < shortlist.length; i += RANK_BATCH) {
        const batch = shortlist.slice(i, i + RANK_BATCH);
        const results = await session.rankBatch(
          batch.map((b) => ({
            videoId: b.video.videoId,
            title: b.video.title,
            description: b.video.description,
            channelTitle: b.video.channelTitle,
            searchContext: `${topic.name} — ${b.video.queryText}`,
          })),
          hints,
        );
        const byId = new Map(results.map((r) => [r.videoId, r]));
        for (const b of batch) {
          const r = byId.get(b.video.videoId);
          if (!r) continue;
          if (!r.isEnglish) {
            logger.info('Rejected non-English video', { title: b.video.title });
            continue;
          }
          const finalScore = b.ruleScore * RULE_WEIGHT + r.relevanceScore * LLM_WEIGHT;
          await runs.scoreVideo(runId, b.video.videoId, {
            ruleScore: b.ruleScore, llmScore: r.relevanceScore, finalScore, reason: r.reason, summary: r.summary, tags: r.tags,
          });
          await videos.setCategory(b.video.videoId, r.parentCategory || null, r.subCategory || null);
          scored.push({ video: b.video, finalScore, summary: r.summary, reason: r.reason });
        }
      }

      const top = scored.sort((a, b) => b.finalScore - a.finalScore).slice(0, EMAIL_TOP);
      for (const [index, t] of top.entries()) {
        await runs.markEmailed(runId, t.video.videoId, index + 1);
      }

      let htmlPath: string | null = null;
      if (top.length > 0) {
        const digest = this.deps.renderer.render({
          title: `${topic.name} daily digest`,
          dateLabel: new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' }),
          topicId: topic.id,
          videos: top.map((t) => ({ ...t.video, summary: t.summary, reason: t.reason })),
        });
        htmlPath = await saveDigestReport(this.deps.reportsDir, `${topic.slug}.html`, digest.html);
        // Email and Telegram are set up for the admin; other users read their digest in the app.
        const notifiers = deliversExternally(this.deps.ownerSub, topic.ownerId) ? this.deps.notifiers : [];
        for (const n of notifiers) {
          try {
            await n.send(`${topic.name} daily digest`, digest.html, digest.text);
          } catch (err: unknown) {
            logger.error('Digest delivery failed', { channel: n.channel, err: err instanceof Error ? err.message : String(err) });
          }
        }
      }

      await runs.finish(runId, {
        status: 'success',
        discoveredCount: found.length,
        shortlistedCount: shortlist.length,
        emailedCount: top.length,
        ranker: shortlist.length > 0 ? session.provider : null,
        rankerNote: session.note,
        htmlPath,
        error: null,
      });
      logger.info('Run complete', { runId, found: found.length, ranker: session.provider });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error('Run failed', { runId, err: message });
      await runs.finish(runId, {
        status: 'failed', discoveredCount: 0, shortlistedCount: 0, emailedCount: 0, ranker: null, rankerNote: null, htmlPath: null, error: message,
      });
    }
  }

  private async searchAll(topic: Topic, publishedAfter: Date): Promise<IFoundVideo[]> {
    const byId = new Map<string, IFoundVideo>();
    const queries = topic.queries.filter((q) => q.isActive);
    for (const q of queries) {
      const results = await this.deps.search.search(q.queryText, publishedAfter);
      logger.info('YouTube search done', { query: q.queryText, count: results.length });
      for (const v of results) {
        if (!byId.has(v.videoId)) byId.set(v.videoId, v);
      }
    }
    return [...byId.values()];
  }
}

/** The configured email and Telegram channels belong to the admin (OWNER_SUB); with no admin set (development) everyone uses them. */
export function deliversExternally(ownerSub: string, userId: string): boolean {
  return ownerSub === '' || userId === ownerSub;
}

function bestKeywordScore(v: IFoundVideo, prefs: Map<string, number>): number {
  const text = `${v.title} ${v.description}`.toLowerCase();
  let best = 0;
  for (const [keyword, score] of prefs) {
    if (text.includes(keyword.toLowerCase()) && Math.abs(score) > Math.abs(best)) best = score;
  }
  return best;
}

function tasteVideo(v: IFoundVideo): ITasteVideo {
  return { videoId: v.videoId, title: v.title, channelId: v.channelId, isShort: v.isShort, durationSeconds: v.durationSeconds ?? null };
}
