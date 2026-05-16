import { describe, it, expect, beforeEach } from 'bun:test';
import { QueueStateService } from './queue-state.service';
import type { Video } from '../models';

function makeVideo(videoId: string): Video {
  return {
    videoId,
    title: `Video ${videoId}`,
    channelId: null,
    channelTitle: `Channel ${videoId}`,
    publishedAt: '2024-01-01T00:00:00Z',
    url: `https://youtube.com/watch?v=${videoId}`,
    description: null,
    thumbnailUrl: null,
    firstSeenAt: '2024-01-01T00:00:00Z',
    isShort: 0,
    defaultLanguage: 'en',
  };
}

describe('QueueStateService', () => {
  let svc: QueueStateService;

  beforeEach(() => {
    svc = new QueueStateService();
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
