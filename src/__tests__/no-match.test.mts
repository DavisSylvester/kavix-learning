/**
 * "Doesn't match criteria" (reason no_match): one tap hides the video for that user, pushes its channel
 * down in the topic, and runs the AI tune at once instead of after the debounce. The tuner is a fake.
 */
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { startHarness, foundVideo, FakeTuner, type TestHarness } from './helpers.mjs';
import { REASONS } from '../feedback/taste.mjs';
import { TUNER_SYSTEM_PROMPT } from '../tuning/tuner-prompt.mjs';

let h: TestHarness;
const tuner = new FakeTuner();
const sleeps: number[] = [];
let topicId = '';

beforeAll(async () => {
  h = await startHarness(
    {
      tuner,
      // Records how long each scheduled tune would wait, and waits only briefly.
      sleep: async (ms: number): Promise<void> => {
        sleeps.push(ms);
        await Bun.sleep(20);
      },
    },
    { TUNE_DEBOUNCE_MS: '60000' },
  );
  const topic = (await (await h.call('POST', '/v1/topics', { name: 'No match topic' }, 'auth0|nora')).json()) as { id: string };
  topicId = topic.id;
  await h.call('POST', `/v1/topics/${topicId}/queries`, { queryText: 'aluminum extrusion' }, 'auth0|nora');
  for (const v of [foundVideo('nm1', 1, 'Extrusion of pasta at home'), foundVideo('nm2', 1, 'Extrusion CNC build')]) {
    await h.container.repos.videos.upsertFound(v, 'topic');
  }
}, 120000);
afterAll(async () => h.stop());

describe("Doesn't match criteria", () => {
  it('is offered as a topic-scoped dislike reason', () => {
    const info = REASONS.find((r) => r.id === 'no_match');
    expect(info).toEqual({ id: 'no_match', label: "Doesn't match criteria", verdict: 'down', group: 'content', scope: 'topic' });
  });

  it('tells the tuner what no_match means', () => {
    expect(TUNER_SYSTEM_PROMPT).toContain('no_match means the video does not fit');
  });

  it('hides the video and tunes right away, without waiting out the debounce', async () => {
    const res = await h.call('POST', '/v1/feedback', { videoId: 'nm1', verdict: 'down', reasons: ['no_match'], topicId }, 'auth0|nora');
    expect(res.status).toBe(201);
    const body = (await res.json()) as { hidden: boolean };
    expect(body.hidden).toBe(true);

    for (let i = 0; i < 50 && tuner.inputs.length === 0; i++) await Bun.sleep(50);
    expect(tuner.inputs.length).toBe(1);
    expect(sleeps).toEqual([]);
    expect(tuner.inputs[0]?.feedback[0]?.reasons).toEqual(['no_match']);
  });

  it('a plain dislike still waits for the debounce', async () => {
    sleeps.length = 0;
    await h.call('POST', '/v1/feedback', { videoId: 'nm2', verdict: 'down', reasons: ['too_basic'], topicId }, 'auth0|nora');
    for (let i = 0; i < 40 && sleeps.length === 0; i++) await Bun.sleep(50);
    expect(sleeps.length).toBe(1);
    expect(sleeps[0]).toBeGreaterThan(50000);
  });
});
