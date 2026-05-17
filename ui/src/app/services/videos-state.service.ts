import { Injectable, inject, signal, computed, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiService } from './api.service';
import { QueueStateService } from './queue-state.service';
import type { Topic, Video } from '../models';

function todayString(): string {
  return new Date().toISOString().slice(0, 10);
}

function normalizeVideo(v: Video): Video {
  return {
    ...v,
    firstSeenAt: v.firstSeenAt.includes('T')
      ? v.firstSeenAt
      : v.firstSeenAt.replace(' ', 'T') + 'Z',
  };
}

@Injectable({ providedIn: 'root' })
export class VideosStateService {
  private readonly api = inject(ApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly queueState = inject(QueueStateService);

  readonly videos = signal<Video[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = signal(50);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly searchTerm = signal('');
  readonly selectedDate = signal(todayString());
  readonly deleteTarget = signal<Video | null>(null);
  readonly deleteReason = signal('');
  readonly deleting = signal(false);
  readonly ratingsByVideoId = signal<Map<string, number>>(new Map());
  readonly submittingRating = signal(false);
  readonly selectedVideo = signal<Video | null>(null);

  // Filter signals
  readonly shortsFilter = signal<'all' | 'shorts' | 'no-shorts'>('all');
  readonly topicFilter = signal<number | null>(null);
  readonly topics = signal<Topic[]>([]);

  // Checkbox selection
  readonly selectedVideoIds = signal<Set<string>>(new Set());
  readonly hasSelection = computed(() => this.selectedVideoIds().size > 0);
  readonly selectionCount = computed(() => this.selectedVideoIds().size);

  readonly filteredVideos = computed(() => {
    const term = this.searchTerm().toLowerCase().trim();
    const all = this.videos();
    if (!term) return all;
    return all.filter(
      (v) =>
        v.title.toLowerCase().includes(term) ||
        (v.channelTitle ?? '').toLowerCase().includes(term),
    );
  });

  readonly selectedVideos = computed(() =>
    this.filteredVideos().filter((v) => this.selectedVideoIds().has(v.videoId)),
  );

  readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.total() / this.pageSize())),
  );

  readonly hasPagination = computed(() => this.total() > this.pageSize());

  todayString(): string {
    return todayString();
  }

  loadVideos(): void {
    this.loading.set(true);
    this.error.set(null);
    this.clearSelection();

    const date = this.selectedDate();

    let isShort: '0' | '1' | undefined;
    if (this.shortsFilter() === 'shorts') isShort = '1';
    else if (this.shortsFilter() === 'no-shorts') isShort = '0';

    const topicId = this.topicFilter() ?? undefined;

    this.api
      .getVideos(this.page(), this.pageSize(), date || undefined, true, isShort, topicId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.videos.set(res.videos.map(normalizeVideo));
          this.total.set(res.total);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          console.error('[VideosStateService] loadVideos error:', err);
          this.error.set('Failed to load videos. Is the API server running? (bun run dev:api)');
          this.loading.set(false);
        },
      });
  }

  loadTopics(): void {
    this.api
      .getTopics()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => this.topics.set(res.data),
        error: (err: unknown) => console.error('[VideosStateService] loadTopics error:', err),
      });
  }

  setSearchTerm(term: string): void {
    this.searchTerm.set(term);
  }

  onDateChange(date: string): void {
    this.selectedDate.set(date);
    this.page.set(1);
    this.loadVideos();
  }

  clearDate(): void {
    this.selectedDate.set('');
    this.page.set(1);
    this.loadVideos();
  }

  goToToday(): void {
    this.selectedDate.set(todayString());
    this.page.set(1);
    this.loadVideos();
  }

  setShortsFilter(value: 'all' | 'shorts' | 'no-shorts'): void {
    this.shortsFilter.set(value);
    this.page.set(1);
    this.loadVideos();
  }

  setTopicFilter(topicId: number | null): void {
    this.topicFilter.set(topicId);
    this.page.set(1);
    this.loadVideos();
  }

  toggleSelect(videoId: string): void {
    this.selectedVideoIds.update((set) => {
      const next = new Set(set);
      if (next.has(videoId)) next.delete(videoId);
      else next.add(videoId);
      return next;
    });
  }

  selectAll(): void {
    this.selectedVideoIds.set(new Set(this.filteredVideos().map((v) => v.videoId)));
  }

  clearSelection(): void {
    this.selectedVideoIds.set(new Set());
  }

  isSelected(videoId: string): boolean {
    return this.selectedVideoIds().has(videoId);
  }

  promptDelete(video: Video): void {
    this.deleteTarget.set(video);
    this.deleteReason.set('');
  }

  cancelDelete(): void {
    this.deleteTarget.set(null);
    this.deleteReason.set('');
  }

  confirmDelete(): void {
    const video = this.deleteTarget();
    const reason = this.deleteReason().trim();
    if (!video || !reason) return;

    this.deleting.set(true);
    this.api
      .deleteVideo(video.videoId, reason)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.videos.update((all) => all.filter((v) => v.videoId !== video.videoId));
          this.total.update((n) => n - 1);
          this.queueState.removeFromQueue(video.videoId);
          this.deleteTarget.set(null);
          this.deleteReason.set('');
          this.deleting.set(false);
        },
        error: (err: unknown) => {
          console.error('[VideosStateService] deleteVideo error:', err);
          this.error.set('Failed to delete video.');
          this.deleting.set(false);
        },
      });
  }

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

  setRating(videoId: string, topicId: number, rating: number): void {
    if (this.submittingRating()) return;
    this.submittingRating.set(true);
    this.api
      .submitRating(topicId, videoId, rating)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.ratingsByVideoId.update((map) => {
            const next = new Map(map);
            next.set(videoId, saved.rating);
            return next;
          });
          this.submittingRating.set(false);
        },
        error: (err: unknown) => {
          console.error('[VideosStateService] setRating error:', err);
          this.submittingRating.set(false);
          this.error.set('Failed to save rating.');
        },
      });
  }

  getRatingForVideo(videoId: string): number {
    return this.ratingsByVideoId().get(videoId) ?? 0;
  }

  openPlayer(video: Video): void {
    this.selectedVideo.set(video);
  }

  closePlayer(): void {
    this.selectedVideo.set(null);
  }
}
