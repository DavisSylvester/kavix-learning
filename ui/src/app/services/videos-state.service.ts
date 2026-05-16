import { Injectable, inject, signal, computed, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiService } from './api.service';
import type { Video } from '../models';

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
    const date = this.selectedDate();
    this.api
      .getVideos(this.page(), this.pageSize(), date || undefined)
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
