/** The search window: never older than maxAgeDays; otherwise since the last successful run. */
import { describe, it, expect } from 'bun:test';
import { TopicRunnerService } from '../jobs/topic-runner.service.mjs';
import type { Topic } from '../types/index.mjs';
import type { ITopicRunnerDeps } from '../interfaces/index.mjs';

const DAY = 24 * 3600 * 1000;
const now = new Date('2026-12-21T12:00:00.000Z');
const runner = new TopicRunnerService({} as unknown as ITopicRunnerDeps);
const topic = (maxAgeDays: number | null): Topic => ({ id: 't', ownerId: 'auth0|tester', name: 'T', slug: 't', isActive: true, maxAgeDays, queries: [], createdAt: now.toISOString() });

describe('publishedAfterFor', () => {
  it('first run with no limit searches the last day', () => {
    expect(runner.publishedAfterFor(topic(null), null, now).getTime()).toBe(now.getTime() - DAY);
  });

  it('first run with a 365-day limit searches the whole year', () => {
    expect(runner.publishedAfterFor(topic(365), null, now).getTime()).toBe(now.getTime() - 365 * DAY);
  });

  it('later runs search since the last success', () => {
    const last = new Date(now.getTime() - 2 * DAY);
    expect(runner.publishedAfterFor(topic(365), last, now)).toEqual(last);
  });

  it('never searches further back than the limit', () => {
    const last = new Date(now.getTime() - 500 * DAY);
    expect(runner.publishedAfterFor(topic(365), last, now).getTime()).toBe(now.getTime() - 365 * DAY);
  });
});

describe('manualPublishedAfterFor', () => {
  it('a search the user starts covers the whole 365-day window, even right after another run', () => {
    const last = new Date(now.getTime() - 3600 * 1000);
    expect(runner.manualPublishedAfterFor(topic(365), last, now).getTime()).toBe(now.getTime() - 365 * DAY);
  });

  it('without a limit it searches since the last success, like the daily job', () => {
    const last = new Date(now.getTime() - 2 * DAY);
    expect(runner.manualPublishedAfterFor(topic(null), last, now)).toEqual(last);
  });

  it('without a limit or an earlier run it searches the last day', () => {
    expect(runner.manualPublishedAfterFor(topic(null), null, now).getTime()).toBe(now.getTime() - DAY);
  });
});
