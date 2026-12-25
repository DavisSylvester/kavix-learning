import { Injectable, inject, signal, computed } from '@angular/core';
import { ApiService } from './api.service';
import { QueueStateService } from './queue-state.service';
import { TuningStateService } from './tuning-state.service';
import { hiddenNotice } from './feedback-logic';
import { describeHttpError } from './http-error';
import type { IFeedbackChoice } from '../components/feedback-chips/feedback-chips.component';
import type {
  IReasonInfo,
  IVideoQuery,
  IVideoWithRating,
  IVideosResponse,
  ITopicWithStats,
  ITopicsResponse,
  VideoSource,
} from '../interfaces';

export type ShortsFilter = 'all' | 'shorts' | 'no-shorts';

export const PUBLISHED_WITHIN_PRESETS: readonly { label: string; value: string }[] = [
  { label: 'Any time', value: '' },
  { label: 'Last 7 days', value: '7' },
  { label: 'Last 30 days', value: '30' },
  { label: 'Last 90 days', value: '90' },
  { label: 'Last 365 days', value: '365' },
] as const;

@Injectable({ providedIn: 'root' })
export class VideosStateService {
  private readonly api: ApiService = inject(ApiService);
  private readonly queueState: QueueStateService = inject(QueueStateService);
  private readonly tuningState: TuningStateService = inject(TuningStateService);

  readonly videos = signal<IVideoWithRating[]>([]);
  readonly total = signal<number>(0);
  readonly page = signal<number>(1);
  readonly pageSize = signal<number>(50);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly searchTerm = signal<string>('');
  readonly selectedVideo = signal<{ videoId: string; title: string; channelTitle: string | null } | null>(null);
  readonly submittingRating = signal<boolean>(false);
  /** Reason chips from the API, loaded once. */
  readonly reasons = signal<IReasonInfo[]>([]);
  /** Videos whose feedback is being saved. */
  readonly savingFeedback = signal<ReadonlySet<string>>(new Set<string>());

  // Server-side filters
  readonly selectedDate = signal<string>('');
  readonly shortsFilter = signal<ShortsFilter>('all');
  readonly topicFilter = signal<string | null>(null);
  readonly sourceFilter = signal<VideoSource | null>(null);
  readonly categoryFilter = signal<string | null>(null);
  readonly englishOnly = signal<boolean>(true);
  readonly publishedWithin = signal<number | null>(null);

  readonly topics = signal<ITopicWithStats[]>([]);
  readonly categories = signal<string[]>([]);

  // Checkbox selection
  readonly selectedVideoIds = signal<ReadonlySet<string>>(new Set<string>());
  readonly hasSelection = computed<boolean>(() => this.selectedVideoIds().size > 0);
  readonly selectionCount = computed<number>(() => this.selectedVideoIds().size);

  // Delete / block / category dialogs
  readonly deleteTarget = signal<IVideoWithRating | null>(null);
  readonly deleting = signal<boolean>(false);
  readonly categoryTarget = signal<IVideoWithRating | null>(null);
  readonly categoryChoice = signal<string>('');
  readonly categoryNew = signal<string>('');
  readonly categorySub = signal<string>('');

  readonly filteredVideos = computed<IVideoWithRating[]>(() => {
    const term: string = this.searchTerm().toLowerCase().trim();
    const all: IVideoWithRating[] = this.videos();
    if (!term) return all;
    return all.filter(
      (v) =>
        v.title.toLowerCase().includes(term) ||
        (v.channelTitle ?? '').toLowerCase().includes(term),
    );
  });

  readonly selectedVideos = computed<IVideoWithRating[]>(() =>
    this.filteredVideos().filter((v) => this.selectedVideoIds().has(v.videoId)),
  );

  readonly totalPages = computed<number>(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  readonly hasPagination = computed<boolean>(() => this.total() > this.pageSize());

  todayString(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private buildQuery(): IVideoQuery {
    const q: IVideoQuery = {
      page: this.page(),
      pageSize: this.pageSize(),
      englishOnly: this.englishOnly(),
    };
    if (this.selectedDate()) q.date = this.selectedDate();
    if (this.shortsFilter() === 'shorts') q.isShort = true;
    else if (this.shortsFilter() === 'no-shorts') q.isShort = false;
    const topicId: string | null = this.topicFilter();
    if (topicId) q.topicId = topicId;
    const source: VideoSource | null = this.sourceFilter();
    if (source) q.source = source;
    const category: string | null = this.categoryFilter();
    if (category) q.category = category;
    const within: number | null = this.publishedWithin();
    if (within !== null) q.publishedWithinDays = within;
    return q;
  }

  loadVideos(): void {
    this.loading.set(true);
    this.error.set(null);
    this.clearSelection();

    this.api.getVideos(this.buildQuery()).subscribe({
      next: (res: IVideosResponse): void => {
        this.videos.set(res.videos);
        this.total.set(res.total);
        this.loading.set(false);
      },
      error: (err: unknown): void => {
        console.error('[VideosStateService] loadVideos error:', err);
        this.error.set(describeHttpError(err, 'Failed to load videos.'));
        this.loading.set(false);
      },
    });
  }

  loadTopics(): void {
    this.api.getTopics().subscribe({
      next: (res: ITopicsResponse): void => this.topics.set(res.data),
      error: (err: unknown): void => console.error('[VideosStateService] loadTopics error:', err),
    });
  }

  loadCategories(): void {
    this.api.getCategories().subscribe({
      next: (cats: string[]): void => this.categories.set(cats),
      error: (): void => this.categories.set([]),
    });
  }

  private reloadFromFirstPage(): void {
    this.page.set(1);
    this.loadVideos();
  }

  setSearchTerm(term: string): void {
    this.searchTerm.set(term);
  }

  onDateChange(date: string): void {
    this.selectedDate.set(date);
    this.reloadFromFirstPage();
  }

  clearDate(): void {
    this.onDateChange('');
  }

  goToToday(): void {
    this.onDateChange(this.todayString());
  }

  setShortsFilter(value: ShortsFilter): void {
    this.shortsFilter.set(value);
    this.reloadFromFirstPage();
  }

  setTopicFilter(topicId: string | null): void {
    this.topicFilter.set(topicId || null);
    this.reloadFromFirstPage();
  }

  setSourceFilter(source: VideoSource | null): void {
    this.sourceFilter.set(source || null);
    this.reloadFromFirstPage();
  }

  setCategoryFilter(category: string | null): void {
    this.categoryFilter.set(category || null);
    this.reloadFromFirstPage();
  }

  setEnglishOnly(value: boolean): void {
    this.englishOnly.set(value);
    this.reloadFromFirstPage();
  }

  setPublishedWithin(days: number | null): void {
    const ok: boolean = days === null || (Number.isInteger(days) && days >= 1 && days <= 3650);
    this.publishedWithin.set(ok ? days : null);
    this.reloadFromFirstPage();
  }

  // ── Selection ──────────────────────────────────────────────────────────────
  toggleSelect(videoId: string): void {
    this.selectedVideoIds.update((set) => {
      const next: Set<string> = new Set(set);
      if (next.has(videoId)) next.delete(videoId);
      else next.add(videoId);
      return next;
    });
  }

  selectAll(): void {
    this.selectedVideoIds.set(new Set(this.filteredVideos().map((v) => v.videoId)));
  }

  clearSelection(): void {
    this.selectedVideoIds.set(new Set<string>());
  }

  isSelected(videoId: string): boolean {
    return this.selectedVideoIds().has(videoId);
  }

  // ── Delete ─────────────────────────────────────────────────────────────────
  promptDelete(video: IVideoWithRating): void {
    this.deleteTarget.set(video);
  }

  cancelDelete(): void {
    this.deleteTarget.set(null);
  }

  confirmDelete(): void {
    const video: IVideoWithRating | null = this.deleteTarget();
    if (!video) return;
    this.deleting.set(true);
    this.api.deleteVideo(video.videoId).subscribe({
      next: (): void => {
        this.removeLocally(video.videoId);
        this.queueState.forgetVideo(video.videoId);
        this.deleteTarget.set(null);
        this.deleting.set(false);
      },
      error: (err: unknown): void => {
        this.notice.set(describeHttpError(err, 'Failed to delete the video.'));
        this.deleting.set(false);
      },
    });
  }

  private removeLocally(videoId: string): void {
    const before: number = this.videos().length;
    this.videos.update((all) => all.filter((v) => v.videoId !== videoId));
    if (this.videos().length < before) this.total.update((n) => Math.max(0, n - 1));
  }

  // ── Paging ─────────────────────────────────────────────────────────────────
  prevPage(): void {
    if (this.page() > 1) {
      this.page.update((p) => p - 1);
      this.loadVideos();
    }
  }

  nextPage(): void {
    if (this.page() < this.totalPages()) {
      this.page.update((p) => p + 1);
      this.loadVideos();
    }
  }

  // ── Feedback (thumbs + reason chips) ──────────────────────────────────────
  loadReasons(): void {
    if (this.reasons().length > 0) return;
    this.api.getFeedbackReasons().subscribe({
      next: (r): void => this.reasons.set(r.reasons),
      error: (): void => this.reasons.set([]),
    });
  }

  isSavingFeedback(videoId: string): boolean {
    return this.savingFeedback().has(videoId);
  }

  sendFeedback(video: IVideoWithRating, choice: IFeedbackChoice): void {
    this.markSaving(video.videoId, true);
    this.api.submitFeedback({
      videoId: video.videoId,
      verdict: choice.verdict,
      reasons: choice.reasons,
      note: choice.note,
      topicId: this.topicFilter(),
      surface: 'web',
      channelScope: choice.channelScope,
    }).subscribe({
      next: (res): void => {
        this.markSaving(video.videoId, false);
        this.tuningState.verdictSent(res.feedback.topicId, res.feedback.verdict, res.tunePrompt ?? false);
        if (res.hidden) {
          const hideChannel = res.feedback.reasons.includes('not_channel') && video.channelId !== null;
          this.videos.update((all) => all.filter((v) => v.videoId !== video.videoId && !(hideChannel && v.channelId === video.channelId)));
          this.total.update((t) => Math.max(0, t - 1));
          this.notice.set(hiddenNotice(res.feedback.reasons, hideChannel ? video.channelTitle ?? 'that channel' : null));
          return;
        }
        this.videos.update((all) =>
          all.map((v) => (v.videoId === video.videoId ? { ...v, verdict: res.feedback.verdict, reasons: res.feedback.reasons } : v)),
        );
      },
      error: (err: unknown): void => {
        this.markSaving(video.videoId, false);
        this.notice.set(describeHttpError(err, 'Failed to save your feedback.'));
      },
    });
  }

  clearFeedback(video: IVideoWithRating): void {
    this.markSaving(video.videoId, true);
    this.api.removeFeedback(video.videoId).subscribe({
      next: (): void => {
        this.markSaving(video.videoId, false);
        this.videos.update((all) => all.map((v) => (v.videoId === video.videoId ? { ...v, verdict: null, reasons: [] } : v)));
      },
      error: (err: unknown): void => {
        this.markSaving(video.videoId, false);
        this.notice.set(describeHttpError(err, 'Failed to undo your feedback.'));
      },
    });
  }

  private markSaving(videoId: string, saving: boolean): void {
    this.savingFeedback.update((s) => {
      const next = new Set(s);
      if (saving) next.add(videoId);
      else next.delete(videoId);
      return next;
    });
  }

  // ── Short flag ─────────────────────────────────────────────────────────────
  toggleShort(video: IVideoWithRating): void {
    const next: boolean = !video.isShort;
    this.api.setShort(video.videoId, next).subscribe({
      next: (): void => {
        this.videos.update((all) =>
          all.map((v) => (v.videoId === video.videoId ? { ...v, isShort: next } : v)),
        );
        const f: ShortsFilter = this.shortsFilter();
        if ((f === 'shorts' && !next) || (f === 'no-shorts' && next)) this.removeLocally(video.videoId);
      },
      error: (err: unknown): void => this.notice.set(describeHttpError(err, 'Failed to update the Short flag.')),
    });
  }

  // ── Category ───────────────────────────────────────────────────────────────
  promptCategory(video: IVideoWithRating): void {
    this.categoryTarget.set(video);
    this.categoryChoice.set(video.parentCategory ?? '');
    this.categoryNew.set('');
    this.categorySub.set(video.subCategory ?? '');
    this.loadCategories();
  }

  cancelCategory(): void {
    this.categoryTarget.set(null);
  }

  saveCategory(): void {
    const video: IVideoWithRating | null = this.categoryTarget();
    const parent: string = (this.categoryNew().trim() || this.categoryChoice()).trim();
    if (!video || !parent) return;
    const sub: string | null = this.categorySub().trim() || null;
    this.api.setCategory(video.videoId, parent, sub).subscribe({
      next: (): void => {
        this.videos.update((all) =>
          all.map((v) =>
            v.videoId === video.videoId ? { ...v, parentCategory: parent, subCategory: sub } : v,
          ),
        );
        this.categoryTarget.set(null);
        this.loadCategories();
      },
      error: (err: unknown): void => this.notice.set(describeHttpError(err, 'Failed to save the category.')),
    });
  }

  // ── Blocks / unsubscribe ───────────────────────────────────────────────────
  blockVideo(video: IVideoWithRating): void {
    if (!confirm(`Block "${video.title}"? It will no longer show up anywhere.`)) return;
    this.api.addBlock('video', video.videoId, video.title).subscribe({
      next: (): void => {
        this.removeLocally(video.videoId);
        this.queueState.forgetVideo(video.videoId);
      },
      error: (err: unknown): void => this.notice.set(describeHttpError(err, 'Failed to block the video.')),
    });
  }

  blockChannel(video: IVideoWithRating): void {
    if (!video.channelId) return;
    const name: string = video.channelTitle ?? video.channelId;
    if (!confirm(`Block channel "${name}"? All its videos will be hidden.`)) return;
    this.api.addBlock('channel', video.channelId, name).subscribe({
      next: (): void => this.loadVideos(),
      error: (err: unknown): void => this.notice.set(describeHttpError(err, 'Failed to block the channel.')),
    });
  }

  unsubscribe(video: IVideoWithRating): void {
    if (!video.channelId) return;
    const name: string = video.channelTitle ?? video.channelId;
    if (!confirm(`Unsubscribe from "${name}" on YouTube?`)) return;
    this.api.unsubscribeChannel(video.channelId).subscribe({
      next: (): void => this.notice.set(`Unsubscribed from ${name}.`),
      error: (err: unknown): void => this.notice.set(describeHttpError(err, 'Failed to unsubscribe.')),
    });
  }

  // ── Player ─────────────────────────────────────────────────────────────────
  openPlayer(video: { videoId: string; title: string; channelTitle: string | null }): void {
    this.selectedVideo.set({
      videoId: video.videoId,
      title: video.title,
      channelTitle: video.channelTitle,
    });
  }

  closePlayer(): void {
    this.selectedVideo.set(null);
  }
}
