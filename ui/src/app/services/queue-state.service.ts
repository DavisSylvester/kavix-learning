import { Injectable, inject, signal, computed } from '@angular/core';
import { ApiService } from './api.service';
import { describeHttpError } from './http-error';
import type { IPlaylistResult, IQueueItem, IQueueable } from '../interfaces';

/** Watch queue, stored on the server per signed-in user (shared with mobile). */
@Injectable({ providedIn: 'root' })
export class QueueStateService {
  private readonly api: ApiService = inject(ApiService);

  readonly queue = signal<IQueueItem[]>([]);
  readonly currentIndex = signal<number>(-1);
  readonly isPlaying = signal<boolean>(false);
  readonly currentVideo = computed<IQueueItem | null>(() => this.queue()[this.currentIndex()] ?? null);

  readonly error = signal<string | null>(null);
  readonly playlist = signal<IPlaylistResult | null>(null);
  readonly creatingPlaylist = signal<boolean>(false);

  load(): void {
    this.api.getQueue().subscribe({
      next: (items: IQueueItem[]): void => {
        const playingId: string | undefined = this.currentVideo()?.videoId;
        this.queue.set(items);
        if (playingId) this.currentIndex.set(items.findIndex((i) => i.videoId === playingId));
      },
      error: (err: unknown): void => this.error.set(describeHttpError(err, 'Could not load the queue.')),
    });
  }

  isInQueue(videoId: string): boolean {
    return this.queue().some((v) => v.videoId === videoId);
  }

  addToQueue(video: IQueueable): void {
    if (this.isInQueue(video.videoId)) return;
    this.api.addToQueue(video.videoId).subscribe({
      next: (item: IQueueItem): void => {
        if (!this.isInQueue(item.videoId)) this.queue.update((q) => [...q, item]);
      },
      error: (err: unknown): void => this.error.set(describeHttpError(err, 'Could not add to the queue.')),
    });
  }

  addManyToQueue(videos: IQueueable[]): void {
    for (const video of videos) this.addToQueue(video);
  }

  removeFromQueue(videoId: string): void {
    const idx: number = this.queue().findIndex((v) => v.videoId === videoId);
    if (idx === -1) return;

    this.queue.update((q) => q.filter((v) => v.videoId !== videoId));

    const current: number = this.currentIndex();
    if (idx === current) {
      this.currentIndex.set(-1);
      this.isPlaying.set(false);
    } else if (idx < current) {
      this.currentIndex.update((i) => i - 1);
    }

    this.api.removeFromQueue(videoId).subscribe({
      error: (err: unknown): void => {
        this.error.set(describeHttpError(err, 'Could not remove from the queue.'));
        this.load();
      },
    });
  }

  /** Drops a video locally (e.g. after it was deleted); the server already removed it. */
  forgetVideo(videoId: string): void {
    const idx: number = this.queue().findIndex((v) => v.videoId === videoId);
    if (idx === -1) return;
    this.queue.update((q) => q.filter((v) => v.videoId !== videoId));
    const current: number = this.currentIndex();
    if (idx === current) {
      this.currentIndex.set(-1);
      this.isPlaying.set(false);
    } else if (idx < current) {
      this.currentIndex.update((i) => i - 1);
    }
  }

  clearQueue(): void {
    this.queue.set([]);
    this.currentIndex.set(-1);
    this.isPlaying.set(false);
    this.api.clearQueue().subscribe({
      error: (err: unknown): void => {
        this.error.set(describeHttpError(err, 'Could not clear the queue.'));
        this.load();
      },
    });
  }

  moveUp(index: number): void {
    if (index <= 0) return;
    this.reorder(index, index - 1);
  }

  moveDown(index: number): void {
    if (index >= this.queue().length - 1) return;
    this.reorder(index, index + 1);
  }

  reorder(fromIndex: number, toIndex: number): void {
    const q: IQueueItem[] = [...this.queue()];
    if (fromIndex < 0 || fromIndex >= q.length) return;
    if (toIndex < 0 || toIndex >= q.length) return;
    if (fromIndex === toIndex) return;

    const [item] = q.splice(fromIndex, 1);
    if (!item) return;
    q.splice(toIndex, 0, item);
    this.queue.set(q);

    // Keep currentIndex pointing at the same video after the move
    const current: number = this.currentIndex();
    if (current === fromIndex) {
      this.currentIndex.set(toIndex);
    } else if (fromIndex < current && toIndex >= current) {
      this.currentIndex.update((i) => i - 1);
    } else if (fromIndex > current && toIndex <= current) {
      this.currentIndex.update((i) => i + 1);
    }

    this.api.reorderQueue(q.map((v) => v.videoId)).subscribe({
      error: (err: unknown): void => {
        this.error.set(describeHttpError(err, 'Could not save the new order.'));
        this.load();
      },
    });
  }

  playVideo(index: number): void {
    if (index < 0 || index >= this.queue().length) return;
    this.currentIndex.set(index);
    this.isPlaying.set(true);
  }

  onVideoEnded(): void {
    const next: number = this.currentIndex() + 1;
    if (next < this.queue().length) {
      this.currentIndex.set(next);
      // isPlaying stays true: the effect in VideosComponent opens the next video
    } else {
      this.isPlaying.set(false);
    }
  }

  playAll(): void {
    if (this.queue().length === 0) return;
    this.currentIndex.set(0);
    this.isPlaying.set(true);
  }

  createPlaylist(title?: string): void {
    this.creatingPlaylist.set(true);
    this.playlist.set(null);
    this.error.set(null);
    this.api.createPlaylist(title).subscribe({
      next: (result: IPlaylistResult): void => {
        this.playlist.set(result);
        this.creatingPlaylist.set(false);
      },
      error: (err: unknown): void => {
        this.error.set(describeHttpError(err, 'Could not create the YouTube playlist.'));
        this.creatingPlaylist.set(false);
      },
    });
  }
}
