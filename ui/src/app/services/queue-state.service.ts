import { Injectable, signal, computed } from '@angular/core';
import type { Video } from '../models';

const STORAGE_KEY = 'ydd-queue';

@Injectable({ providedIn: 'root' })
export class QueueStateService {
  readonly queue = signal<Video[]>([]);
  readonly currentIndex = signal<number>(-1);
  readonly isPlaying = signal<boolean>(false);
  readonly currentVideo = computed(() => this.queue()[this.currentIndex()] ?? null);

  constructor() {
    this.hydrate();
  }

  private hydrate(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw) as { queue?: Video[]; currentIndex?: number };
      this.queue.set(Array.isArray(data.queue) ? data.queue : []);
      this.currentIndex.set(typeof data.currentIndex === 'number' ? data.currentIndex : -1);
    } catch {
      // Corrupt storage — start fresh
    }
  }

  private persist(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ queue: this.queue(), currentIndex: this.currentIndex() }),
      );
    } catch {
      // Ignore write errors (e.g. private browsing quota)
    }
  }

  isInQueue(videoId: string): boolean {
    return this.queue().some((v) => v.videoId === videoId);
  }

  addToQueue(video: Video): void {
    if (this.isInQueue(video.videoId)) return;
    this.queue.update((q) => [...q, video]);
    this.persist();
  }

  addManyToQueue(videos: Video[]): void {
    const existing = new Set(this.queue().map((v) => v.videoId));
    const toAdd = videos.filter((v) => !existing.has(v.videoId));
    if (toAdd.length === 0) return;
    this.queue.update((q) => [...q, ...toAdd]);
    this.persist();
  }

  removeFromQueue(videoId: string): void {
    const idx = this.queue().findIndex((v) => v.videoId === videoId);
    if (idx === -1) return;

    this.queue.update((q) => q.filter((v) => v.videoId !== videoId));

    const current = this.currentIndex();
    if (idx === current) {
      this.currentIndex.set(-1);
      this.isPlaying.set(false);
    } else if (idx < current) {
      this.currentIndex.update((i) => i - 1);
    }

    this.persist();
  }

  clearQueue(): void {
    this.queue.set([]);
    this.currentIndex.set(-1);
    this.isPlaying.set(false);
    this.persist();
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
    const q = [...this.queue()];
    if (fromIndex < 0 || fromIndex >= q.length) return;
    if (toIndex < 0 || toIndex >= q.length) return;

    const [item] = q.splice(fromIndex, 1);
    if (!item) return;
    q.splice(toIndex, 0, item);
    this.queue.set(q);

    // Keep currentIndex pointing at the same video after the move
    const current = this.currentIndex();
    if (current === fromIndex) {
      this.currentIndex.set(toIndex);
    } else if (fromIndex < current && toIndex >= current) {
      this.currentIndex.update((i) => i - 1);
    } else if (fromIndex > current && toIndex <= current) {
      this.currentIndex.update((i) => i + 1);
    }

    this.persist();
  }

  playVideo(index: number): void {
    if (index < 0 || index >= this.queue().length) return;
    this.currentIndex.set(index);
    this.isPlaying.set(true);
  }

  onVideoEnded(): void {
    const next = this.currentIndex() + 1;
    if (next < this.queue().length) {
      this.currentIndex.set(next);
      // isPlaying stays true — the effect in VideosComponent opens the next video
    } else {
      this.isPlaying.set(false);
    }
  }

  playAll(): void {
    if (this.queue().length === 0) return;
    this.currentIndex.set(0);
    this.isPlaying.set(true);
  }
}
