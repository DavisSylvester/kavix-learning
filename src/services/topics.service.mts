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

  public async list(): Promise<{ data: TopicWithStats[]; count: number }> {
    const [topics, counts, lastRuns] = await Promise.all([this.topics.list(), this.runs.videoCountsByTopic(), this.runs.latestByTopic()]);
    const data = topics.map((t) => ({ ...t, videoCount: counts.get(t.id) ?? 0, lastRun: lastRuns.get(t.id) ?? null }));
    return { data, count: data.length };
  }

  public async get(id: string): Promise<Topic | null> {
    return this.topics.findById(id);
  }

  public async create(name: string, maxAgeDays: number | null): Promise<Topic> {
    const base = slugify(name) || 'topic';
    let slug = base;
    for (let n = 2; await this.topics.slugExists(slug); n++) slug = `${base}-${n}`;
    return this.topics.create(name.trim(), slug, maxAgeDays);
  }

  public async update(id: string, changes: { name?: string; isActive?: boolean; maxAgeDays?: number | null }): Promise<Topic | null> {
    const clean: { name?: string; isActive?: boolean; maxAgeDays?: number | null } = {};
    if (changes.name !== undefined) clean.name = changes.name.trim();
    if (changes.isActive !== undefined) clean.isActive = changes.isActive;
    if (changes.maxAgeDays !== undefined) clean.maxAgeDays = changes.maxAgeDays;
    return this.topics.update(id, clean);
  }

  /** Deletes the topic and its runs, ratings and learned preferences. Videos stay (other topics may share them). */
  public async delete(id: string): Promise<boolean> {
    const deleted = await this.topics.delete(id);
    if (!deleted) return false;
    await Promise.all([this.runs.deleteForTopic(id), this.ratings.deleteForTopic(id), this.preferences.deleteForTopic(id), this.profiles.deleteForTopic(id), this.picks.deleteForTopic(id), this.suggestions.deleteForTopic(id)]);
    return true;
  }

  public async addQuery(topicId: string, queryText: string, priority: number): Promise<TopicQuery | null> {
    return this.topics.addQuery(topicId, queryText.trim(), priority);
  }

  public async updateQuery(queryId: string, queryText: string, priority: number): Promise<TopicQuery | null> {
    return this.topics.updateQuery(queryId, { queryText: queryText.trim(), priority });
  }

  public async setQueryActive(queryId: string, isActive: boolean): Promise<TopicQuery | null> {
    return this.topics.updateQuery(queryId, { isActive });
  }

  public async deleteQuery(queryId: string): Promise<boolean> {
    return this.topics.deleteQuery(queryId);
  }

  public async startSearch(topicId: string): Promise<{ runId: string } | null> {
    return this.runner.start(topicId);
  }
}

export function slugify(name: string): string {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
