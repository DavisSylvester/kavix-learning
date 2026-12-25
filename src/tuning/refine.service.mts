import { randomUUID } from 'node:crypto';
import type { Feedback, Topic, TuningResult } from '../types/index.mjs';
import type { IFoundVideo, IRefineDeps, ITasteVideo } from '../interfaces/index.mjs';
import { scoreByRules } from '../ranking/rules.mjs';
import { isHidden, tasteAdjustment } from '../feedback/taste.mjs';
import { logger } from '../config/logger.mjs';

const DAY_MS: number = 24 * 3600 * 1000;
/** A refine without a topic age limit looks back this far. */
const DEFAULT_WINDOW_DAYS: number = 90;
const SHORTLIST: number = 12;
const RULE_WEIGHT: number = 0.55;
const LLM_WEIGHT: number = 0.45;
/** Below this the model judged the video a poor match; it is not offered. */
const MIN_RELEVANCE: number = 5;

export type RefineOutcome = { status: 'refined'; added: number; query: string } | { status: 'skipped'; reason: string };

/**
 * Refine and search now: after a dislike, runs the tuner's refined query (one page), drops what the
 * user hid, judged or was already offered, ranks the rest local-first with their taste, and keeps the
 * best few as "Better picks" for that user and topic.
 */
export class RefineService {

  public constructor(private readonly deps: IRefineDeps) {}

  public async refine(userId: string, topic: Topic, result: TuningResult, recent: Feedback[]): Promise<RefineOutcome> {
    const latest = recent[0];
    if (!latest || latest.verdict !== 'down') return { status: 'skipped', reason: 'newest verdict is not a dislike' };
    const query = result.refinedQuery.trim();
    if (!query) return { status: 'skipped', reason: 'no refined query' };
    const quota = await this.deps.guard.status();
    if (!quota.allowed) {
      logger.info('Refine skipped', { topicId: topic.id, reason: quota.reason });
      return { status: 'skipped', reason: quota.reason ?? 'quota' };
    }

    await this.deps.ledger.countRefine();
    const now = (this.deps.now ?? ((): Date => new Date()))();
    const publishedAfter = new Date(now.getTime() - (topic.maxAgeDays ?? DEFAULT_WINDOW_DAYS) * DAY_MS);
    const found = await this.deps.search.search(query, publishedAfter, { maxPages: 1 });

    const taste = await this.deps.taste.load(userId, topic.id);
    const judged = await this.deps.feedback.judgedVideoIds(userId);
    const offered = await this.deps.picks.offeredIds(userId, topic.id);
    const fresh = found.filter((v) => !judged.has(v.videoId) && !offered.has(v.videoId) && !isHidden(tasteOf(v), taste));
    const shortlist = fresh
      .map((v) => ({ v, rule: scoreByRules({ title: v.title, description: v.description, publishedAt: v.publishedAt, queryText: query, channelPreference: 0, keywordPreference: 0 }) + tasteAdjustment(tasteOf(v), taste) }))
      .sort((a, b) => b.rule - a.rule)
      .slice(0, SHORTLIST);
    if (shortlist.length === 0) return { status: 'refined', added: 0, query };

    const session = await this.deps.ranking.startSession();
    const ranked = await session.rankBatch(
      shortlist.map(({ v }) => ({ videoId: v.videoId, title: v.title, description: v.description, channelTitle: v.channelTitle, searchContext: `${topic.name} — ${query}` })),
      { knownCategories: await this.deps.videos.listCategories(), channelCategoryHints: {}, taste: { wants: result.wants, avoids: result.avoids } },
    );
    const byId = new Map(ranked.map((r) => [r.videoId, r]));
    const scored = shortlist
      .map(({ v, rule }) => ({ v, rule, r: byId.get(v.videoId) }))
      .filter((x) => x.r !== undefined && x.r.isEnglish && x.r.relevanceScore >= MIN_RELEVANCE)
      .map((x) => ({ ...x, score: x.rule * RULE_WEIGHT + (x.r?.relevanceScore ?? 0) * LLM_WEIGHT }))
      .sort((a, b) => b.score - a.score)
      .slice(0, this.deps.picksPerRefine);

    const refineId = randomUUID();
    for (const s of scored) {
      await this.deps.videos.upsertFound(s.v, 'topic');
      if (s.r) await this.deps.videos.setCategory(s.v.videoId, s.r.parentCategory || null, s.r.subCategory || null);
      await this.deps.picks.add({
        userId,
        topicId: topic.id,
        videoId: s.v.videoId,
        refineId,
        query,
        becauseOfVideoId: latest.videoId,
        score: s.score,
        summary: s.r?.summary ?? null,
        reason: s.r?.reason ?? null,
      });
    }
    logger.info('Refine done', { topicId: topic.id, found: found.length, fresh: fresh.length, added: scored.length, ranker: session.provider });
    return { status: 'refined', added: scored.length, query };
  }
}

function tasteOf(v: IFoundVideo): ITasteVideo {
  return { videoId: v.videoId, title: v.title, channelId: v.channelId, isShort: v.isShort, durationSeconds: v.durationSeconds ?? null };
}
