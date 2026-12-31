/**
 * Phase 1 of AI-assisted search feedback: thumbs up/down with reason chips, hard hides,
 * soft taste weights, and the per-user video list. In-memory MongoDB, real JWT checks.
 */
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { startHarness, foundVideo, giveFeed, type TestHarness } from './helpers.mjs';
import { emptyTaste, isHidden, matchedPatterns, tasteAdjustment } from '../feedback/taste.mjs';
import type { ITasteVideo } from '../interfaces/index.mjs';

const tv = (over: Partial<ITasteVideo> = {}): ITasteVideo => ({ videoId: 'v', title: 'A build video', channelId: 'c', isShort: false, durationSeconds: 600, ...over });

describe('taste rules (pure)', () => {
  it('detects title patterns', () => {
    expect(matchedPatterns(tv({ title: 'CNC basics for beginners' }))).toContain('too_basic');
    expect(matchedPatterns(tv({ title: 'I tried it... INSANE RESULTS!!' }))).toContain('clickbait');
    expect(matchedPatterns(tv({ title: 'Router review and unboxing' }))).toContain('reaction_review');
    expect(matchedPatterns(tv({ isShort: true }))).toContain('shorts');
    expect(matchedPatterns(tv({ title: 'Building a DIY CNC frame' }))).toEqual([]);
  });

  it('hides blocked channels and seen videos only', () => {
    const t = emptyTaste();
    t.blockedChannels.add('bad');
    t.seenVideos.add('old');
    expect(isHidden(tv({ channelId: 'bad' }), t)).toBe(true);
    expect(isHidden(tv({ videoId: 'old' }), t)).toBe(true);
    expect(isHidden(tv(), t)).toBe(false);
  });

  it('scores down disliked channels, patterns and overly long videos', () => {
    const t = emptyTaste();
    expect(tasteAdjustment(tv(), t)).toBe(0);
    t.channelWeights.set('c', -0.5);
    expect(tasteAdjustment(tv(), t)).toBe(-1);
    t.patternWeights.set('too_basic', -1);
    expect(tasteAdjustment(tv({ title: 'Intro to CNC' }), t)).toBe(-2.5);
    t.durationCapSeconds = 300;
    expect(tasteAdjustment(tv({ durationSeconds: 900, channelId: null }), t)).toBe(-2);
  });
});

let h: TestHarness;
beforeAll(async () => {
  h = await startHarness();
  for (const v of [
    foundVideo('fb1', 1, 'Aluminum extrusion CNC build'),
    foundVideo('fb2', 1, 'Extrusion basics for beginners'),
    foundVideo('fb3', 1, 'Another extrusion jig'),
  ]) {
    await h.container.repos.videos.upsertFound({ ...v, durationSeconds: 1200 }, 'topic');
  }
  for (const sub of ['auth0|tester', 'auth0|alice', 'auth0|bob', 'auth0|carol', 'auth0|dave', 'auth0|erin', 'auth0|frank']) {
    await giveFeed(h, sub, ['fb1', 'fb2', 'fb3']);
  }
}, 120000);
afterAll(async () => h.stop());

type VideoRow = { videoId: string; verdict: string | null; reasons: string[] };
const listIds = async (sub: string): Promise<VideoRow[]> =>
  ((await (await h.call('GET', '/v1/videos?pageSize=200', undefined, sub)).json()) as { videos: VideoRow[] }).videos;

describe('feedback API', () => {
  it('lists the reason chips', async () => {
    const body = (await (await h.call('GET', '/v1/feedback/reasons')).json()) as { reasons: { id: string; scope: string }[] };
    expect(body.reasons.map((r) => r.id)).toContain('not_channel');
    expect(body.reasons.find((r) => r.id === 'clickbait')?.scope).toBe('global');
    expect(body.reasons.find((r) => r.id === 'off_topic')?.scope).toBe('topic');
  });

  it('rejects an unknown reason and a missing video', async () => {
    expect((await h.call('POST', '/v1/feedback', { videoId: 'fb1', verdict: 'down', reasons: ['nope'] })).status).toBe(400);
    expect((await h.call('POST', '/v1/feedback', { videoId: 'missing', verdict: 'down' })).status).toBe(404);
  });

  it('"Not this channel" hides the channel for that user only, and undo brings it back', async () => {
    const res = await h.call('POST', '/v1/feedback', { videoId: 'fb1', verdict: 'down', reasons: ['not_channel'], surface: 'mobile' }, 'auth0|alice');
    expect(res.status).toBe(201);
    const body = (await res.json()) as { hidden: boolean; feedback: { verdict: string; reasons: string[]; surface: string } };
    expect(body).toMatchObject({ hidden: true, feedback: { verdict: 'down', reasons: ['not_channel'], surface: 'mobile' } });

    expect((await listIds('auth0|alice')).map((v) => v.videoId)).not.toContain('fb1');
    expect((await listIds('auth0|bob')).map((v) => v.videoId)).toContain('fb1');

    expect((await h.call('DELETE', '/v1/feedback/fb1', undefined, 'auth0|alice')).status).toBe(200);
    expect((await listIds('auth0|alice')).map((v) => v.videoId)).toContain('fb1');
  });

  it('attaches the caller\'s verdict and keeps one verdict per video', async () => {
    await h.call('POST', '/v1/feedback', { videoId: 'fb3', verdict: 'down', reasons: ['clickbait'] }, 'auth0|carol');
    await h.call('POST', '/v1/feedback', { videoId: 'fb3', verdict: 'up', reasons: ['great_depth', 'clickbait'] }, 'auth0|carol');
    const row = (await listIds('auth0|carol')).find((v) => v.videoId === 'fb3');
    // Chips that don't match the verdict are dropped.
    expect(row).toMatchObject({ verdict: 'up', reasons: ['great_depth'] });
    expect((await listIds('auth0|dave')).find((v) => v.videoId === 'fb3')?.verdict).toBeNull();
  });

  it('learns soft weights with the right scope', async () => {
    // A topic id only counts when the topic is the caller's own.
    const topicId = ((await (await h.call('POST', '/v1/topics', { name: 'Erin topic' }, 'auth0|erin')).json()) as { id: string }).id;
    await h.call('POST', '/v1/feedback', { videoId: 'fb2', verdict: 'down', reasons: ['too_basic', 'too_long', 'shorts'], topicId }, 'auth0|erin');
    const inTopic = await h.container.repos.taste.load('auth0|erin', topicId);
    const elsewhere = await h.container.repos.taste.load('auth0|erin', 'other-topic');
    expect(inTopic.patternWeights.get('too_basic')).toBeLessThan(0);
    expect(elsewhere.patternWeights.get('too_basic')).toBeUndefined();
    expect(elsewhere.patternWeights.get('shorts')).toBeLessThan(0);
    expect(elsewhere.durationCapSeconds).toBe(960);
  });

  it('the legacy star endpoint still records a verdict', async () => {
    expect((await h.call('POST', '/v1/ratings', { videoId: 'fb3', rating: 1 }, 'auth0|frank')).status).toBe(201);
    expect((await listIds('auth0|frank')).find((v) => v.videoId === 'fb3')?.verdict).toBe('down');
  });
});

describe('star migration mapping', () => {
  it('maps 4-5 to up, 1-2 to down and 3 to nothing', async () => {
    const { ratingToVerdict } = await import('../scripts/ratings-to-feedback.mjs');
    expect([5, 4, 3, 2, 1].map(ratingToVerdict)).toEqual(['up', 'up', null, 'down', 'down']);
  });
});
