/**
 * Phase 2 of AI-assisted search feedback: debounced topic tuning writes a per-user taste profile,
 * and the ranker prompt carries it. The tuner is a fake (no Claude calls).
 */
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { Value } from '@sinclair/typebox/value';
import { startHarness, foundVideo, FakeTuner, type TestHarness } from './helpers.mjs';
import { buildRankingUserPrompt } from '../ranking/prompt.mjs';
import { parseTunerReply } from '../tuning/tuner-prompt.mjs';
import { JobSchema } from '../types/index.mjs';
import type { ITunerInput } from '../interfaces/index.mjs';

describe('tuner reply and ranker prompt (pure)', () => {
  const input: ITunerInput = {
    topicName: 'Extrusion',
    queries: [{ id: 'q1', queryText: 'aluminum extrusion', isActive: true }],
    currentProfile: null,
    feedback: [{ verdict: 'down', reasons: ['too_basic'], note: null, title: 'Intro', channelTitle: null }],
  };

  it('keeps valid suggestions and drops ones pointing at unknown queries', () => {
    const reply = JSON.stringify({
      wants: [' Builds ', ''],
      avoids: ['Intros'],
      refinedQuery: ' extrusion cnc build ',
      suggestions: [
        { action: 'add_exclusion', queryId: 'q1', after: '-beginner', rationale: 'Three beginner dislikes.' },
        { action: 'replace', queryId: 'nope', after: 'x', rationale: 'r' },
        { action: 'add', queryId: null, after: 'extrusion router build', rationale: 'Liked builds.' },
        { action: 'deactivate', queryId: 'q1', after: null, rationale: 'Mostly off-topic.' },
      ],
    });
    const out = parseTunerReply(reply, input);
    expect(out.wants).toEqual(['Builds']);
    expect(out.refinedQuery).toBe('extrusion cnc build');
    expect(out.suggestions.map((s) => s.action)).toEqual(['add_exclusion', 'add', 'deactivate']);
    expect(out.suggestions[0]?.after).toBe('beginner');
  });

  it('puts the taste profile into the ranking prompt only when present', () => {
    const v = [{ videoId: 'a', title: 't', description: 'd', channelTitle: null, searchContext: 's' }];
    expect(buildRankingUserPrompt(v, { knownCategories: [], channelCategoryHints: {} })).not.toContain('Wants:');
    const withTaste = buildRankingUserPrompt(v, { knownCategories: [], channelCategoryHints: {}, taste: { wants: ['Builds'], avoids: ['Intros'] } });
    expect(withTaste).toContain('Wants: Builds');
    expect(withTaste).toContain('Avoids: Intros');
  });

  it('accepts the tune job', () => {
    expect(Value.Check(JobSchema, { type: 'tune', userId: 'u', topicId: 't', generation: 2 })).toBe(true);
    expect(Value.Check(JobSchema, { type: 'tune', userId: 'u', topicId: 't', generation: 0 })).toBe(false);
  });
});

let h: TestHarness;
const tuner = new FakeTuner();
let topicId = '';
beforeAll(async () => {
  // Real (short) waits so a second verdict can supersede the first scheduled tune.
  h = await startHarness({ tuner, sleep: async (): Promise<void> => Bun.sleep(150) });
  const topic = (await (await h.call('POST', '/v1/topics', { name: 'Extrusion tuning' }, 'auth0|tina')).json()) as { id: string };
  topicId = topic.id;
  await h.call('POST', `/v1/topics/${topicId}/queries`, { queryText: 'aluminum extrusion' }, 'auth0|tina');
  for (const v of [foundVideo('tu1', 1, 'Extrusion basics for beginners'), foundVideo('tu2', 1, 'Extrusion CNC build')]) {
    await h.container.repos.videos.upsertFound(v, 'topic');
  }
}, 120000);
afterAll(async () => h.stop());

describe('debounced tuning', () => {
  it('two quick verdicts make one tune, and the profile is saved for that user', async () => {
    await h.call('POST', '/v1/feedback', { videoId: 'tu1', verdict: 'down', reasons: ['too_basic'], topicId, note: 'too beginner' }, 'auth0|tina');
    await h.call('POST', '/v1/feedback', { videoId: 'tu2', verdict: 'up', reasons: ['great_depth'], topicId }, 'auth0|tina');
    await Bun.sleep(600);
    expect(tuner.inputs.length).toBe(1);
    const seen = tuner.inputs[0];
    expect(seen?.topicName).toBe('Extrusion tuning');
    expect(seen?.feedback.map((f) => f.verdict).sort()).toEqual(['down', 'up']);
    expect(seen?.feedback.find((f) => f.verdict === 'down')?.note).toBe('too beginner');

    const panel = (await (await h.call('GET', `/v1/topics/${topicId}/tuning`, undefined, 'auth0|tina')).json()) as { profile: { wants: string[]; avoids: string[] } | null };
    expect(panel.profile).toMatchObject({ wants: ['Hands-on builds'], avoids: ['Beginner overviews'] });
    // Topics are private: another user cannot see this one's panel.
    expect((await h.call('GET', `/v1/topics/${topicId}/tuning`, undefined, 'auth0|someone')).status).toBe(404);
  });

  it('"tune now" runs without waiting and 404s for unknown topics', async () => {
    const before = tuner.inputs.length;
    expect((await h.call('POST', `/v1/topics/${topicId}/tuning/run`, undefined, 'auth0|tina')).status).toBe(200);
    expect(tuner.inputs.length).toBe(before + 1);
    expect((await h.call('POST', '/v1/topics/000000000000000000000000/tuning/run', undefined, 'auth0|tina')).status).toBe(404);
  });
});
