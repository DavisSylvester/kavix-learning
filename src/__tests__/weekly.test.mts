/**
 * Phase 5 of AI-assisted search feedback: the weekly summary email (per topic: likes, dislikes and
 * their reasons, what the AI learned, Better picks found, query changes waiting for the owner).
 */
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { Value } from '@sinclair/typebox/value';
import { startHarness, foundVideo, FakeTuner, type TestHarness } from './helpers.mjs';
import { JobSchema } from '../types/index.mjs';

const OWNER = 'auth0|weekly-owner';
let h: TestHarness;
const tuner = new FakeTuner();

beforeAll(async () => {
  h = await startHarness({ tuner, sleep: async (): Promise<void> => undefined }, { OWNER_SUB: OWNER });
}, 120000);
afterAll(async () => h.stop());

describe('weekly summary', () => {
  it('accepts the weekly job', () => {
    expect(Value.Check(JobSchema, { type: 'weekly' })).toBe(true);
  });

  it('sends nothing when there was no activity', async () => {
    expect(await h.container.weekly.build()).toBeNull();
    expect(await h.container.weekly.send()).toBe(false);
    expect(h.notifier.sent.length).toBe(0);
  });

  it('summarizes a topic with reasons, the owner profile and pending changes, and sends it', async () => {
    const topic = (await (await h.call('POST', '/v1/topics', { name: 'Weekly topic' }, OWNER)).json()) as { id: string };
    await h.call('POST', `/v1/topics/${topic.id}/queries`, { queryText: 'extrusion' }, OWNER);
    const queryId = ((await (await h.call('GET', `/v1/topics/${topic.id}`, undefined, OWNER)).json()) as { queries: { id: string }[] }).queries[0]?.id ?? null;
    tuner.result = {
      wants: ['Router builds'],
      avoids: ['Unboxings'],
      refinedQuery: '',
      suggestions: [{ action: 'add_exclusion', queryId, after: 'unboxing', rationale: 'Two unboxing dislikes.' }],
    };
    for (const id of ['w1', 'w2', 'w3']) await h.container.repos.videos.upsertFound(foundVideo(id, 1, `Extrusion ${id}`), 'topic');
    await h.call('POST', '/v1/feedback', { videoId: 'w1', verdict: 'down', reasons: ['reaction_review'], topicId: topic.id }, OWNER);
    await h.call('POST', '/v1/feedback', { videoId: 'w2', verdict: 'down', reasons: ['reaction_review', 'too_long'], topicId: topic.id }, OWNER);
    await h.call('POST', '/v1/feedback', { videoId: 'w3', verdict: 'up', topicId: topic.id }, OWNER);
    await Bun.sleep(300);

    const summary = await h.container.weekly.build();
    expect(summary?.pendingTotal).toBe(1);
    expect(summary?.subject).toBe('Kavix Learning weekly: 1 query change to review');
    const row = summary?.topics.find((t) => t.topicId === topic.id);
    expect(row).toMatchObject({ likes: 1, dislikes: 2, wants: ['Router builds'], avoids: ['Unboxings'] });
    expect(row?.topReasons[0]).toEqual({ label: 'Reaction/review', count: 2 });
    expect(summary?.html).toContain('Exclude');
    expect(summary?.html).toContain(`/videos?topicId=${topic.id}`);
    expect(summary?.text).toContain('Weekly topic: 1 liked, 2 passed on');
    expect(summary?.text).toContain(`/videos?topicId=${topic.id}`);

    expect(await h.container.weekly.send()).toBe(true);
    expect(h.notifier.sent.at(-1)?.subject).toBe('Kavix Learning weekly: 1 query change to review');
  });
});
