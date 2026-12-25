import type { Feedback, QuerySuggestion, Topic, TuningResult } from '../types/index.mjs';
import type { QuerySuggestionsRepository } from '../repository/query-suggestions.repository.mjs';
import type { TopicsRepository } from '../repository/topics.repository.mjs';
import type { TopicsService } from '../services/topics.service.mjs';
import { logger } from '../config/logger.mjs';

export type DecideOutcome =
  | { status: 'ok'; suggestion: QuerySuggestion; topic: Topic | null }
  | { status: 'forbidden' | 'not_found' | 'already_decided' | 'query_gone' };

/**
 * Query suggestions: the tuner proposes, the topic's owner approves. Queries stay shared, so other
 * users' feedback feeds the owner's suggestions (owner's decision, 2026-12-25).
 */
export class SuggestionsService {

  public constructor(
    private readonly suggestions: QuerySuggestionsRepository,
    private readonly topicsRepo: TopicsRepository,
    private readonly topics: TopicsService,
    /** Auth0 subject of the owner. Empty = anyone may decide (local development). */
    private readonly ownerSub: string,
  ) {}

  public canDecide(userId: string): boolean {
    return this.ownerSub === '' || userId === this.ownerSub;
  }

  /** Saves the tuner's suggestions as pending (duplicates and recently rejected ideas are skipped). */
  public async record(userId: string, topic: Topic, result: TuningResult, recent: Feedback[]): Promise<number> {
    const evidence = [...recent.filter((f) => f.verdict === 'down'), ...recent.filter((f) => f.verdict === 'up')].slice(0, 5).map((f) => f.videoId);
    let added = 0;
    for (const s of result.suggestions) {
      const query = s.queryId ? topic.queries.find((q) => q.id === s.queryId) : undefined;
      if (s.action !== 'add' && !query) continue;
      const ok = await this.suggestions.addIfNew({
        topicId: topic.id,
        userId,
        action: s.action,
        queryId: s.queryId,
        before: query?.queryText ?? null,
        after: s.after,
        rationale: s.rationale,
        evidenceVideoIds: evidence,
      });
      if (ok) added++;
    }
    if (added > 0) logger.info('Query suggestions added', { topicId: topic.id, added });
    return added;
  }

  public async pendingForTopic(topicId: string): Promise<QuerySuggestion[]> {
    return this.suggestions.pendingForTopic(topicId);
  }

  /** Accepts (and applies) or rejects a suggestion. Only the owner may decide. */
  public async decide(userId: string, id: string, accept: boolean): Promise<DecideOutcome> {
    if (!this.canDecide(userId)) return { status: 'forbidden' };
    const s = await this.suggestions.find(id);
    if (!s) return { status: 'not_found' };
    if (s.status !== 'pending') return { status: 'already_decided' };
    if (!accept) {
      await this.suggestions.decide(id, 'rejected', userId);
      return { status: 'ok', suggestion: { ...s, status: 'rejected' }, topic: await this.topicsRepo.findById(s.topicId) };
    }
    const applied = await this.apply(s);
    if (!applied) return { status: 'query_gone' };
    if (!(await this.suggestions.decide(id, 'accepted', userId))) return { status: 'already_decided' };
    logger.info('Query suggestion accepted', { topicId: s.topicId, action: s.action });
    return { status: 'ok', suggestion: { ...s, status: 'accepted' }, topic: await this.topicsRepo.findById(s.topicId) };
  }

  private async apply(s: QuerySuggestion): Promise<boolean> {
    const topic = await this.topicsRepo.findById(s.topicId);
    if (!topic) return false;
    const query = s.queryId ? topic.queries.find((q) => q.id === s.queryId) : undefined;
    switch (s.action) {
      case 'add':
        return s.after !== null && (await this.topics.addQuery(topic.id, s.after, 1)) !== null;
      case 'replace':
        return query !== undefined && s.after !== null && (await this.topics.updateQuery(query.id, s.after, query.priority)) !== null;
      case 'deactivate':
        return query !== undefined && (await this.topics.setQueryActive(query.id, false)) !== null;
      case 'add_exclusion': {
        if (!query || !s.after) return false;
        const word = s.after.replace(/^-+/, '').trim();
        const text = new RegExp(`(^|\\s)-${escapeRegex(word)}(\\s|$)`, 'i').test(query.queryText) ? query.queryText : `${query.queryText} -${word}`;
        return (await this.topics.updateQuery(query.id, text, query.priority)) !== null;
      }
    }
  }
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
