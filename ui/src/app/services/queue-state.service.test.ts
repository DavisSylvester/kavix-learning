import { describe, it, expect, beforeEach } from 'bun:test';
import { Injector, runInInjectionContext } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { ApiService } from './api.service';
import { QueueStateService } from './queue-state.service';
import type { IQueueItem, IQueueable } from '../interfaces';

function makeVideo(videoId: string): IQueueable {
  return {
    videoId,
    title: `Video ${videoId}`,
    channelTitle: `Channel ${videoId}`,
    thumbnailUrl: null,
  };
}

/** In-memory stand-in for the /v1/queue endpoints. */
class FakeApi {
  items: IQueueItem[] = [];
  calls: string[] = [];
  failReorder = false;

  getQueue(): Observable<IQueueItem[]> {
    this.calls.push('get');
    return of([...this.items]);
  }

  addToQueue(videoId: string): Observable<IQueueItem> {
    this.calls.push(`add:${videoId}`);
    const item: IQueueItem = {
      id: `id-${videoId}`,
      userId: 'u1',
      videoId,
      title: `Video ${videoId}`,
      channelTitle: null,
      thumbnailUrl: null,
      position: this.items.length,
      addedAt: '2024-01-01T00:00:00Z',
    };
    this.items.push(item);
    return of(item);
  }

  removeFromQueue(videoId: string): Observable<{ success: boolean }> {
    this.calls.push(`remove:${videoId}`);
    this.items = this.items.filter((i) => i.videoId !== videoId);
    return of({ success: true });
  }

  reorderQueue(videoIds: string[]): Observable<IQueueItem[]> {
    this.calls.push(`reorder:${videoIds.join(',')}`);
    if (this.failReorder) return throwError(() => new Error('boom'));
    this.items = videoIds
      .map((id) => this.items.find((i) => i.videoId === id))
      .filter((i): i is IQueueItem => i !== undefined);
    return of([...this.items]);
  }

  clearQueue(): Observable<{ removed: number }> {
    this.calls.push('clear');
    const removed: number = this.items.length;
    this.items = [];
    return of({ removed });
  }

  createPlaylist(): Observable<{ playlistId: string; url: string; added: number }> {
    this.calls.push('playlist');
    return of({ playlistId: 'PL1', url: 'https://www.youtube.com/playlist?list=PL1', added: this.items.length });
  }
}

describe('QueueStateService', () => {
  let svc: QueueStateService;
  let api: FakeApi;

  beforeEach(() => {
    api = new FakeApi();
    const injector: Injector = Injector.create({
      providers: [{ provide: ApiService, useValue: api }],
    });
    svc = runInInjectionContext(injector, () => new QueueStateService());
  });

  it('load replaces the queue with the server copy', () => {
    api.addToQueue('A');
    api.addToQueue('B');
    svc.load();
    expect(svc.queue().map((v) => v.videoId)).toEqual(['A', 'B']);
  });

  it('addToQueue posts to the server and appends the returned item', () => {
    svc.addToQueue(makeVideo('A'));
    expect(api.calls).toContain('add:A');
    expect(svc.queue()[0].id).toBe('id-A');
  });

  it('reorder persists the new order via PUT /queue/order', () => {
    svc.addManyToQueue([makeVideo('A'), makeVideo('B'), makeVideo('C')]);
    svc.reorder(2, 0);
    expect(api.calls.at(-1)).toBe('reorder:C,A,B');
  });

  it('a failed reorder surfaces an error and reloads the server order', () => {
    svc.addManyToQueue([makeVideo('A'), makeVideo('B')]);
    api.failReorder = true;
    svc.moveDown(0);
    expect(svc.error()).not.toBeNull();
    expect(svc.queue().map((v) => v.videoId)).toEqual(['A', 'B']);
  });

  it('removeFromQueue and clearQueue call the server', () => {
    svc.addManyToQueue([makeVideo('A'), makeVideo('B')]);
    svc.removeFromQueue('A');
    expect(api.calls).toContain('remove:A');
    svc.clearQueue();
    expect(api.calls).toContain('clear');
    expect(api.items).toHaveLength(0);
  });

  it('createPlaylist stores the playlist link', () => {
    svc.addToQueue(makeVideo('A'));
    svc.createPlaylist();
    expect(svc.playlist()?.url).toContain('PL1');
    expect(svc.creatingPlaylist()).toBe(false);
  });

  it('forgetVideo drops a deleted video locally without a server call', () => {
    svc.addManyToQueue([makeVideo('A'), makeVideo('B')]);
    const before: number = api.calls.length;
    svc.forgetVideo('A');
    expect(svc.queue().map((v) => v.videoId)).toEqual(['B']);
    expect(api.calls.length).toBe(before);
  });

  it('starts with an empty queue and no current video', () => {
    expect(svc.queue()).toHaveLength(0);
    expect(svc.currentIndex()).toBe(-1);
    expect(svc.currentVideo()).toBeNull();
    expect(svc.isPlaying()).toBe(false);
  });

  it('addToQueue appends a video', () => {
    svc.addToQueue(makeVideo('A'));
    expect(svc.queue()).toHaveLength(1);
    expect(svc.queue()[0].videoId).toBe('A');
  });

  it('addToQueue silently ignores duplicates', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('A'));
    expect(svc.queue()).toHaveLength(1);
  });

  it('isInQueue returns true for queued video', () => {
    svc.addToQueue(makeVideo('A'));
    expect(svc.isInQueue('A')).toBe(true);
    expect(svc.isInQueue('B')).toBe(false);
  });

  it('addManyToQueue adds multiple videos and skips duplicates', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addManyToQueue([makeVideo('A'), makeVideo('B'), makeVideo('C')]);
    expect(svc.queue()).toHaveLength(3);
    expect(svc.queue().map((v) => v.videoId)).toEqual(['A', 'B', 'C']);
  });

  it('removeFromQueue removes a video not being played', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.removeFromQueue('B');
    expect(svc.queue()).toHaveLength(1);
    expect(svc.queue()[0].videoId).toBe('A');
  });

  it('removeFromQueue stops playback when removing now-playing video', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.playVideo(0);
    expect(svc.isPlaying()).toBe(true);
    svc.removeFromQueue('A');
    expect(svc.currentIndex()).toBe(-1);
    expect(svc.isPlaying()).toBe(false);
  });

  it('removeFromQueue decrements currentIndex when removing item before current', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.addToQueue(makeVideo('C'));
    svc.playVideo(2); // playing C at index 2
    svc.removeFromQueue('A'); // removes index 0
    expect(svc.currentIndex()).toBe(1); // C is now at index 1
    expect(svc.currentVideo()!.videoId).toBe('C');
  });

  it('removeFromQueue does not change currentIndex when removing item after current', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.addToQueue(makeVideo('C'));
    svc.playVideo(0); // playing A
    svc.removeFromQueue('C'); // removes index 2
    expect(svc.currentIndex()).toBe(0);
    expect(svc.currentVideo()!.videoId).toBe('A');
  });

  it('playVideo sets currentIndex and isPlaying', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.playVideo(1);
    expect(svc.currentIndex()).toBe(1);
    expect(svc.isPlaying()).toBe(true);
    expect(svc.currentVideo()!.videoId).toBe('B');
  });

  it('onVideoEnded advances to the next video', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.playVideo(0);
    svc.onVideoEnded();
    expect(svc.currentIndex()).toBe(1);
    expect(svc.isPlaying()).toBe(true);
  });

  it('onVideoEnded stops playback at the end of the queue', () => {
    svc.addToQueue(makeVideo('A'));
    svc.playVideo(0);
    svc.onVideoEnded();
    expect(svc.isPlaying()).toBe(false);
    expect(svc.currentIndex()).toBe(0); // stays at last item
  });

  it('clearQueue resets everything', () => {
    svc.addToQueue(makeVideo('A'));
    svc.playVideo(0);
    svc.clearQueue();
    expect(svc.queue()).toHaveLength(0);
    expect(svc.currentIndex()).toBe(-1);
    expect(svc.isPlaying()).toBe(false);
  });

  it('moveUp swaps item with the one above it', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.addToQueue(makeVideo('C'));
    svc.moveUp(1); // move B up
    expect(svc.queue().map((v) => v.videoId)).toEqual(['B', 'A', 'C']);
  });

  it('moveUp does nothing when already at top', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.moveUp(0);
    expect(svc.queue().map((v) => v.videoId)).toEqual(['A', 'B']);
  });

  it('moveDown swaps item with the one below it', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.addToQueue(makeVideo('C'));
    svc.moveDown(1); // move B down
    expect(svc.queue().map((v) => v.videoId)).toEqual(['A', 'C', 'B']);
  });

  it('moveDown does nothing when already at bottom', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.moveDown(1);
    expect(svc.queue().map((v) => v.videoId)).toEqual(['A', 'B']);
  });

  it('reorder moves item and tracks currentIndex to the same video', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.addToQueue(makeVideo('C'));
    svc.playVideo(2); // playing C
    svc.reorder(2, 0); // move C to front
    expect(svc.queue().map((v) => v.videoId)).toEqual(['C', 'A', 'B']);
    expect(svc.currentIndex()).toBe(0); // C is now at index 0
    expect(svc.currentVideo()!.videoId).toBe('C');
  });

  it('playAll starts from the first item', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.playAll();
    expect(svc.currentIndex()).toBe(0);
    expect(svc.isPlaying()).toBe(true);
  });

  it('playAll does nothing when queue is empty', () => {
    svc.playAll();
    expect(svc.currentIndex()).toBe(-1);
    expect(svc.isPlaying()).toBe(false);
  });
});
