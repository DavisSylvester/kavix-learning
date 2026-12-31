import type { Run, Topic, TopicQuery } from '../types/index.mjs';
import type { TopicsRepository } from '../repository/topics.repository.mjs';
import type { RunsRepository } from '../repository/runs.repository.mjs';
import type { RatingsRepository } from '../repository/ratings.repository.mjs';
import type { PreferencesRepository } from '../repository/preferences.repository.mjs';
import type { TopicRunnerService } from '../jobs/topic-runner.service.mjs';
import type { TopicProfilesRepository } from '../repository/topic-profiles.repository.mjs';
import type { BetterPicksRepository } from '../repository/better-picks.repository.mjs';
import type { QuerySuggestionsRepository } from '../repository/query-suggestions.repository.mjs';

export type TopicWithStats = Topic & { videoCount: number; lastRun: Run | null };

export class TopicsService {

  public constructor(
    private readonly topics: TopicsRepository,
    private readonly runs: RunsRepository,
    private readonly ratings: RatingsRepository,
    private readonly preferences: PreferencesRepository,
    private readonly runner: TopicRunnerService,
    private readonly profiles: TopicProfilesRepository,
    private readonly picks: BetterPicksRepository,
    private readonly suggestions: QuerySuggestionsRepository,
  ) {}

  /** The caller's topics. */
  public async list(ownerId: string): Promise<{ data: TopicWithStats[]; count: number }> {
    const [topics, counts, lastRuns] = await Promise.all([this.topics.list(ownerId), this.runs.videoCountsByTopic(ownerId), this.runs.latestByTopic(ownerId)]);
    const data = topics.map((t) => ({ ...t, videoCount: counts.get(t.id) ?? 0, lastRun: lastRuns.get(t.id) ?? null }));
    return { data, count: data.length };
  }

  public async get(ownerId: string, id: string): Promise<Topic | null> {
    return this.topics.findOwned(id, ownerId);
  }

  public async create(ownerId: string, name: string, maxAgeDays: number | null): Promise<Topic> {
    const base = slugify(name) || 'topic';
    let slug = base;
    for (let n = 2; await this.topics.slugExists(slug); n++) slug = `${base}-${n}`;
    return this.topics.create(ownerId, name.trim(), slug, maxAgeDays);
  }

  public async update(ownerId: string, id: string, changes: { name?: string; isActive?: boolean; maxAgeDays?: number | null }): Promise<Topic | null> {
    const clean: { name?: string; isActive?: boolean; maxAgeDays?: number | null } = {};
    if (changes.name !== undefined) clean.name = changes.name.trim();
    if (changes.isActive !== undefined) clean.isActive = changes.isActive;
    if (changes.maxAgeDays !== undefined) clean.maxAgeDays = changes.maxAgeDays;
    return this.topics.update(id, ownerId, clean);
  }

  /** Deletes the caller's topic and its runs, ratings and learned preferences. Videos stay (other topics may share them). */
  public async delete(ownerId: string, id: string): Promise<boolean> {
    const deleted = await this.topics.delete(id, ownerId);
    if (!deleted) return false;
    await Promise.all([this.runs.deleteForTopic(id), this.ratings.deleteForTopic(id), this.preferences.deleteForTopic(id), this.profiles.deleteForTopic(id), this.picks.deleteForTopic(id), this.suggestions.deleteForTopic(id)]);
    return true;
  }

  public async addQuery(ownerId: string, topicId: string, queryText: string, priority: number): Promise<TopicQuery | null> {
    return this.topics.addQuery(topicId, ownerId, queryText.trim(), priority);
  }

  public async updateQuery(ownerId: string, queryId: string, queryText: string, priority: number): Promise<TopicQuery | null> {
    return this.topics.updateQuery(queryId, ownerId, { queryText: queryText.trim(), priority });
  }

  public async setQueryActive(ownerId: string, queryId: string, isActive: boolean): Promise<TopicQuery | null> {
    return this.topics.updateQuery(queryId, ownerId, { isActive });
  }

  public async deleteQuery(ownerId: string, queryId: string): Promise<boolean> {
    return this.topics.deleteQuery(queryId, ownerId);
  }

  /** Starts a search of the caller's topic. Null when it is not theirs (or does not exist). */
  public async startSearch(ownerId: string, topicId: string): Promise<{ runId: string } | null> {
    if (!(await this.topics.findOwned(topicId, ownerId))) return null;
    return this.runner.start(topicId);
  }
}

export function slugify(name: string): string {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
