import { Injectable, inject, signal, computed, DestroyRef } from '@angular/core';
import { ApiService } from './api.service';
import { describeHttpError } from './http-error';
import { pollRun } from './poll-run';
import type {
  IRun,
  ISearchStarted,
  ITopic,
  ITopicQuery,
  ITopicWithStats,
  ITopicsResponse,
} from '../interfaces';

export const MAX_AGE_PRESETS: readonly { label: string; value: string }[] = [
  { label: 'No limit', value: 'none' },
  { label: '7 days', value: '7' },
  { label: '30 days', value: '30' },
  { label: '90 days', value: '90' },
  { label: '365 days', value: '365' },
  { label: 'Custom...', value: 'custom' },
] as const;

/** Converts a preset/custom selection to maxAgeDays (null = no limit, undefined = invalid custom). */
export function resolveMaxAge(preset: string, custom: number | null): number | null | undefined {
  if (preset === 'none') return null;
  if (preset === 'custom') {
    if (custom === null || !Number.isInteger(custom) || custom < 1 || custom > 3650) return undefined;
    return custom;
  }
  return Number(preset);
}

/** Maps a stored maxAgeDays back to the preset select value. */
export function presetFor(maxAgeDays: number | null): string {
  if (maxAgeDays === null) return 'none';
  return [7, 30, 90, 365].includes(maxAgeDays) ? String(maxAgeDays) : 'custom';
}

@Injectable({ providedIn: 'root' })
export class TopicsStateService {
  private readonly api: ApiService = inject(ApiService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  // ── State ──────────────────────────────────────────────────────────────────
  readonly topics = signal<ITopicWithStats[]>([]);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  readonly expandedTopicIds = signal<ReadonlySet<string>>(new Set<string>());

  /** Latest tracked run per topic (while running and after it finishes). */
  readonly runsByTopicId = signal<ReadonlyMap<string, IRun>>(new Map<string, IRun>());
  readonly startingTopicIds = signal<ReadonlySet<string>>(new Set<string>());

  // New-topic form
  readonly showNewTopicForm = signal<boolean>(false);
  readonly newTopicName = signal<string>('');
  readonly newTopicPreset = signal<string>('none');
  readonly newTopicCustomDays = signal<number | null>(null);
  readonly savingTopic = signal<boolean>(false);

  // Topic edit form
  readonly editingTopicId = signal<string | null>(null);
  readonly editTopicName = signal<string>('');
  readonly editTopicActive = signal<boolean>(true);
  readonly editTopicPreset = signal<string>('none');
  readonly editTopicCustomDays = signal<number | null>(null);

  // Query add form
  readonly addingToTopicId = signal<string | null>(null);
  readonly newQueryText = signal<string>('');
  readonly newQueryPriority = signal<number>(1);

  // Query edit form
  readonly editingQueryId = signal<string | null>(null);
  readonly editQueryText = signal<string>('');
  readonly editQueryPriority = signal<number>(1);

  readonly hasTopics = computed<boolean>(() => this.topics().length > 0);

  isExpanded(topicId: string): boolean {
    return this.expandedTopicIds().has(topicId);
  }

  isSearching(topicId: string): boolean {
    return this.startingTopicIds().has(topicId) || this.runsByTopicId().get(topicId)?.status === 'running';
  }

  runFor(topicId: string): IRun | null {
    return this.runsByTopicId().get(topicId) ?? null;
  }

  // ── Actions ────────────────────────────────────────────────────────────────
  loadTopics(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.getTopics().subscribe({
      next: (res: ITopicsResponse): void => {
        this.topics.set(res.data);
        this.loading.set(false);
      },
      error: (err: unknown): void => {
        this.error.set(describeHttpError(err, 'Failed to load topics.'));
        this.loading.set(false);
      },
    });
  }

  /** Reloads without flipping the loading flag (keeps the list mounted). */
  private refreshTopics(): void {
    this.api.getTopics().subscribe({
      next: (res: ITopicsResponse): void => this.topics.set(res.data),
      error: (err: unknown): void => this.notice.set(describeHttpError(err, 'Failed to refresh topics.')),
    });
  }

  toggleExpand(topicId: string): void {
    this.expandedTopicIds.update((prev) => {
      const next: Set<string> = new Set(prev);
      if (next.has(topicId)) next.delete(topicId);
      else next.add(topicId);
      return next;
    });
  }

  openNewTopicForm(): void {
    this.showNewTopicForm.set(true);
    this.newTopicName.set('');
    this.newTopicPreset.set('none');
    this.newTopicCustomDays.set(null);
  }

  cancelNewTopic(): void {
    this.showNewTopicForm.set(false);
  }

  saveTopic(): void {
    const name: string = this.newTopicName().trim();
    if (!name) return;
    const maxAge: number | null | undefined = resolveMaxAge(
      this.newTopicPreset(),
      this.newTopicCustomDays(),
    );
    if (maxAge === undefined) {
      this.notice.set('Enter a number of days between 1 and 3650.');
      return;
    }
    this.savingTopic.set(true);
    this.api.createTopic(name, maxAge).subscribe({
      next: (topic: ITopic): void => {
        this.showNewTopicForm.set(false);
        this.savingTopic.set(false);
        this.notice.set(null);
        this.expandedTopicIds.update((prev) => new Set([...prev, topic.id]));
        this.startAdd(topic.id);
        this.refreshTopics();
      },
      error: (err: unknown): void => {
        this.savingTopic.set(false);
        this.notice.set(describeHttpError(err, 'Failed to create the topic.'));
      },
    });
  }

  // ── Topic edit / delete ────────────────────────────────────────────────────
  startEditTopic(topic: ITopicWithStats): void {
    this.editingTopicId.set(topic.id);
    this.editTopicName.set(topic.name);
    this.editTopicActive.set(topic.isActive);
    this.editTopicPreset.set(presetFor(topic.maxAgeDays));
    this.editTopicCustomDays.set(topic.maxAgeDays);
  }

  cancelEditTopic(): void {
    this.editingTopicId.set(null);
  }

  saveEditTopic(): void {
    const id: string | null = this.editingTopicId();
    const name: string = this.editTopicName().trim();
    if (!id || !name) return;
    const maxAge: number | null | undefined = resolveMaxAge(
      this.editTopicPreset(),
      this.editTopicCustomDays(),
    );
    if (maxAge === undefined) {
      this.notice.set('Enter a number of days between 1 and 3650.');
      return;
    }
    this.api
      .updateTopic(id, { name, isActive: this.editTopicActive(), maxAgeDays: maxAge })
      .subscribe({
        next: (): void => {
          this.editingTopicId.set(null);
          this.notice.set(null);
          this.refreshTopics();
        },
        error: (err: unknown): void => this.notice.set(describeHttpError(err, 'Failed to update the topic.')),
      });
  }

  deleteTopic(topic: ITopicWithStats): void {
    if (!confirm(`Delete topic "${topic.name}" and its queries?`)) return;
    this.api.deleteTopic(topic.id).subscribe({
      next: (): void => {
        this.topics.update((all) => all.filter((t) => t.id !== topic.id));
        this.notice.set(null);
      },
      error: (err: unknown): void => this.notice.set(describeHttpError(err, 'Failed to delete the topic.')),
    });
  }

  // ── Search with progress ───────────────────────────────────────────────────
  runSearch(topicId: string): void {
    if (this.isSearching(topicId)) return;
    this.startingTopicIds.update((prev) => new Set([...prev, topicId]));
    this.notice.set(null);
    this.api.searchTopic(topicId).subscribe({
      next: (started: ISearchStarted): void => {
        this.startingTopicIds.update((prev) => {
          const next: Set<string> = new Set(prev);
          next.delete(topicId);
          return next;
        });
        this.trackRun(topicId, started.runId);
      },
      error: (err: unknown): void => {
        this.startingTopicIds.update((prev) => {
          const next: Set<string> = new Set(prev);
          next.delete(topicId);
          return next;
        });
        this.notice.set(describeHttpError(err, 'Failed to start the search.'));
      },
    });
  }

  private trackRun(topicId: string, runId: string): void {
    const placeholder: IRun = {
      id: runId,
      source: 'topic',
      topicId,
      topicName: null,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      status: 'running',
      discoveredCount: 0,
      shortlistedCount: 0,
      emailedCount: 0,
      publishedAfter: null,
      ranker: null,
      rankerNote: null,
      htmlPath: null,
      error: null,
    };
    this.setRun(topicId, placeholder);

    const sub = pollRun(this.api, runId).subscribe({
      next: (run: IRun): void => this.setRun(topicId, run),
      error: (err: unknown): void => {
        this.notice.set(describeHttpError(err, 'Lost track of the search run.'));
        this.runsByTopicId.update((prev) => {
          const next: Map<string, IRun> = new Map(prev);
          next.delete(topicId);
          return next;
        });
      },
      complete: (): void => this.refreshTopics(),
    });
    this.destroyRef.onDestroy((): void => sub.unsubscribe());
  }

  private setRun(topicId: string, run: IRun): void {
    this.runsByTopicId.update((prev) => new Map(prev).set(topicId, run));
  }

  // ── Queries ────────────────────────────────────────────────────────────────
  startAdd(topicId: string): void {
    this.addingToTopicId.set(topicId);
    this.newQueryText.set('');
    this.newQueryPriority.set(1);
    this.editingQueryId.set(null);
    this.expandedTopicIds.update((prev) => new Set([...prev, topicId]));
  }

  cancelAdd(): void {
    this.addingToTopicId.set(null);
  }

  addQuery(topicId: string): void {
    const text: string = this.newQueryText().trim();
    if (!text) return;
    this.api.addQuery(topicId, text, this.newQueryPriority()).subscribe({
      next: (): void => {
        this.addingToTopicId.set(null);
        this.refreshTopics();
      },
      error: (err: unknown): void => this.notice.set(describeHttpError(err, 'Failed to add the query.')),
    });
  }

  startEdit(query: ITopicQuery): void {
    this.editingQueryId.set(query.id);
    this.editQueryText.set(query.queryText);
    this.editQueryPriority.set(query.priority);
    this.addingToTopicId.set(null);
  }

  cancelEdit(): void {
    this.editingQueryId.set(null);
  }

  saveEdit(): void {
    const id: string | null = this.editingQueryId();
    const text: string = this.editQueryText().trim();
    if (!id || !text) return;
    this.api.updateQuery(id, text, this.editQueryPriority()).subscribe({
      next: (): void => {
        this.editingQueryId.set(null);
        this.refreshTopics();
      },
      error: (err: unknown): void => this.notice.set(describeHttpError(err, 'Failed to update the query.')),
    });
  }

  toggleQuery(query: ITopicQuery): void {
    this.api.toggleQuery(query.id, !query.isActive).subscribe({
      next: (): void => this.refreshTopics(),
      error: (err: unknown): void => this.notice.set(describeHttpError(err, 'Failed to toggle the query.')),
    });
  }

  deleteQuery(queryId: string): void {
    if (!confirm('Delete this query?')) return;
    this.api.deleteQuery(queryId).subscribe({
      next: (): void => this.refreshTopics(),
      error: (err: unknown): void => this.notice.set(describeHttpError(err, 'Failed to delete the query.')),
    });
  }
}
