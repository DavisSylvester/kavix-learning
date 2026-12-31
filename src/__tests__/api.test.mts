/**
 * HTTP API tests against an in-memory MongoDB, with real JWT verification (local RS256 key)
 * and fake YouTube / AI providers. Covers auth, topics + queries, the max-age search window,
 * videos, ratings, queue, runs and stats.
 */
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { startHarness, foundVideo, waitForRun, type TestHarness } from './helpers.mjs';

let h: TestHarness;
beforeAll(async () => {
  h = await startHarness();
}, 120000);
afterAll(async () => h.stop());

describe('health and auth', () => {
  it('GET /health is public', async () => {
    const res = await fetch(`${h.base}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('GET /ready pings MongoDB', async () => {
    const res = await fetch(`${h.base}/ready`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { db: string }).db).toBe('ok');
  });

  it('rejects /v1 without a token', async () => {
    expect((await fetch(`${h.base}/v1/topics`)).status).toBe(401);
  });

  it('rejects a token for another audience', async () => {
    const bad = await h.token('auth0|x', { audience: 'https://other-api' });
    expect((await fetch(`${h.base}/v1/topics`, { headers: { authorization: `Bearer ${bad}` } })).status).toBe(401);
  });

  it('rejects an expired token', async () => {
    const old = await h.token('auth0|x', { expiresIn: '-1m' });
    expect((await fetch(`${h.base}/v1/topics`, { headers: { authorization: `Bearer ${old}` } })).status).toBe(401);
  });

  it('GET /v1/me returns the caller from the token', async () => {
    const res = await h.call('GET', '/v1/me', undefined, 'auth0|me-test');
    expect(await res.json()).toEqual({ sub: 'auth0|me-test', email: 'tester@example.test', isAdmin: true });
  });
});

describe('topics', () => {
  it('creates, renames, disables and deletes a topic', async () => {
    const created = (await (await h.call('POST', '/v1/topics', { name: 'Woodworking Jigs' })).json()) as { id: string; slug: string; maxAgeDays: number | null };
    expect(created.slug).toBe('woodworking-jigs');
    expect(created.maxAgeDays).toBeNull();

    const renamed = (await (await h.call('PATCH', `/v1/topics/${created.id}`, { name: 'Jigs', isActive: false })).json()) as { name: string; isActive: boolean };
    expect(renamed).toMatchObject({ name: 'Jigs', isActive: false });

    expect((await h.call('PATCH', `/v1/topics/${created.id}`, {})).status).toBe(400);
    expect((await h.call('DELETE', `/v1/topics/${created.id}`)).status).toBe(200);
    expect((await h.call('DELETE', `/v1/topics/${created.id}`)).status).toBe(404);
  });

  it('gives duplicate names unique slugs', async () => {
    const a = (await (await h.call('POST', '/v1/topics', { name: 'Dup' })).json()) as { slug: string };
    const b = (await (await h.call('POST', '/v1/topics', { name: 'Dup' })).json()) as { slug: string };
    expect(a.slug).toBe('dup');
    expect(b.slug).toBe('dup-2');
  });

  it('manages queries', async () => {
    const t = (await (await h.call('POST', '/v1/topics', { name: 'Queries' })).json()) as { id: string };
    const q = (await (await h.call('POST', `/v1/topics/${t.id}/queries`, { queryText: 'first', priority: 2 })).json()) as { id: string; isActive: boolean };
    expect(q.isActive).toBe(true);
    const toggled = (await (await h.call('PATCH', `/v1/queries/${q.id}/toggle`, { isActive: false })).json()) as { isActive: boolean };
    expect(toggled.isActive).toBe(false);
    const edited = (await (await h.call('PUT', `/v1/queries/${q.id}`, { queryText: 'second', priority: 3 })).json()) as { queryText: string };
    expect(edited.queryText).toBe('second');
    expect((await h.call('DELETE', `/v1/queries/${q.id}`)).status).toBe(200);
    expect((await h.call('PUT', `/v1/queries/${q.id}`, { queryText: 'x', priority: 1 })).status).toBe(404);
  });

  it('returns 404 for an unknown or malformed topic id', async () => {
    expect((await h.call('GET', '/v1/topics/000000000000000000000000')).status).toBe(404);
    expect((await h.call('GET', '/v1/topics/not-an-id')).status).toBe(404);
  });
});

describe('search run limited to the last year', () => {
  it('only keeps videos published within maxAgeDays, ranks them locally and lists them', async () => {
    h.search.videos = [foundVideo('new1', 3, 'Aluminum extrusion CNC router build'), foundVideo('new2', 200), foundVideo('old1', 400), foundVideo('old2', 900)];
    const topic = (await (await h.call('POST', '/v1/topics', { name: 'Aluminum extrusions projects', maxAgeDays: 365 })).json()) as { id: string };
    await h.call('POST', `/v1/topics/${topic.id}/queries`, { queryText: 'Aluminum extrusions projects' });

    const started = await h.call('POST', `/v1/topics/${topic.id}/search`);
    expect(started.status).toBe(202);
    const { runId } = (await started.json()) as { runId: string };
    const run = await waitForRun(h, runId);
    expect(run).toMatchObject({ status: 'success', discoveredCount: 2, ranker: 'local' });

    const searchedFrom = h.search.calls.at(-1)?.publishedAfter.getTime() ?? 0;
    const yearAgo = Date.now() - 365 * 24 * 3600 * 1000;
    expect(Math.abs(searchedFrom - yearAgo)).toBeLessThan(60_000);

    const list = (await (await h.call('GET', `/v1/videos?topicId=${topic.id}`)).json()) as { videos: { videoId: string; publishedAt: string; parentCategory: string | null }[] };
    expect(list.videos.map((v) => v.videoId).sort()).toEqual(['new1', 'new2']);
    for (const v of list.videos) expect(new Date(v.publishedAt).getTime()).toBeGreaterThanOrEqual(yearAgo);
    expect(list.videos[0]?.parentCategory).toBe('Making');

    const scored = (await (await h.call('GET', `/v1/runs/${runId}/videos`)).json()) as { videos: { llmScore: number; includedInEmail: boolean }[] };
    expect(scored.videos.every((v) => v.llmScore === 8)).toBe(true);
    expect(scored.videos.every((v) => v.includedInEmail)).toBe(true);
  });

  it('records Claude as the ranker when the local AI server is down', async () => {
    h.local.available = false;
    try {
      h.search.videos = [foundVideo('c1', 0.2)];
      const topic = (await (await h.call('POST', '/v1/topics', { name: 'Fallback topic' })).json()) as { id: string };
      await h.call('POST', `/v1/topics/${topic.id}/queries`, { queryText: 'anything' });
      const { runId } = (await (await h.call('POST', `/v1/topics/${topic.id}/search`)).json()) as { runId: string };
      const run = await waitForRun(h, runId);
      expect(run).toMatchObject({ status: 'success', ranker: 'claude' });
      expect(String(run['rankerNote'])).toContain('unreachable');
    } finally {
      h.local.available = true;
    }
  });
});

describe('videos, ratings, queue, stats', () => {
  it('rates, recategorizes, queues and deletes a video', async () => {
    h.search.videos = [foundVideo('q1', 0.2), foundVideo('q2', 0.3)];
    const topic = (await (await h.call('POST', '/v1/topics', { name: 'Queue topic' })).json()) as { id: string };
    await h.call('POST', `/v1/topics/${topic.id}/queries`, { queryText: 'q' });
    const { runId } = (await (await h.call('POST', `/v1/topics/${topic.id}/search`)).json()) as { runId: string };
    await waitForRun(h, runId);

    expect((await h.call('POST', '/v1/ratings', { videoId: 'q1', rating: 5, topicId: topic.id })).status).toBe(201);
    expect((await h.call('POST', '/v1/ratings', { videoId: 'nope', rating: 5 })).status).toBe(404);
    expect((await h.call('POST', '/v1/ratings', { videoId: 'q1', rating: 9 })).status).toBe(400);
    const ratings = (await (await h.call('GET', '/v1/videos/q1/ratings')).json()) as { averageRating: number };
    expect(ratings.averageRating).toBe(5);

    expect((await h.call('PATCH', '/v1/videos/q1/category', { parentCategory: 'Tools', subCategory: 'Jigs' })).status).toBe(200);
    const cats = (await (await h.call('GET', '/v1/videos/categories')).json()) as string[];
    expect(cats).toContain('Tools');

    await h.call('POST', '/v1/queue', { videoId: 'q1' }, 'auth0|queue-user');
    await h.call('POST', '/v1/queue', { videoId: 'q2' }, 'auth0|queue-user');
    await h.call('POST', '/v1/queue', { videoId: 'q1' }, 'auth0|queue-user');
    const reordered = (await (await h.call('PUT', '/v1/queue/order', { videoIds: ['q2', 'q1'] }, 'auth0|queue-user')).json()) as { videoId: string }[];
    expect(reordered.map((i) => i.videoId)).toEqual(['q2', 'q1']);
    const otherUser = (await (await h.call('GET', '/v1/queue', undefined, 'auth0|someone-else')).json()) as unknown[];
    expect(otherUser).toEqual([]);

    // Deleting takes the video out of the caller's own feed and queue only.
    await h.call('POST', '/v1/queue', { videoId: 'q1' });
    await h.call('POST', '/v1/queue', { videoId: 'q2' });
    expect((await h.call('DELETE', '/v1/videos/q1', undefined, 'auth0|queue-user')).status).toBe(404);
    expect((await h.call('DELETE', '/v1/videos/q1')).status).toBe(200);
    expect((await h.call('DELETE', '/v1/videos/q1')).status).toBe(404);
    const after = (await (await h.call('GET', '/v1/queue')).json()) as { videoId: string; position: number }[];
    expect(after).toEqual([expect.objectContaining({ videoId: 'q2', position: 0 })]);
    const othersQueue = (await (await h.call('GET', '/v1/queue', undefined, 'auth0|queue-user')).json()) as { videoId: string }[];
    expect(othersQueue.map((i) => i.videoId)).toEqual(['q2', 'q1']);
    const feed = (await (await h.call('GET', '/v1/videos?pageSize=200')).json()) as { videos: { videoId: string }[] };
    expect(feed.videos.map((v) => v.videoId)).not.toContain('q1');

    const stats = (await (await h.call('GET', '/v1/stats')).json()) as { totalTopics: number; runsToday: number };
    expect(stats.totalTopics).toBeGreaterThan(0);
    expect(stats.runsToday).toBeGreaterThan(0);
  });

  it('one-click rating links only work with a valid signature', async () => {
    const link = h.container.links.link('q2', null, 4);
    const ok = await fetch(link.replace('http://localhost:3101', h.base));
    expect(ok.status).toBe(200);
    const forged = await fetch(link.replace('http://localhost:3101', h.base).replace('r=4', 'r=5'));
    expect(forged.status).toBe(400);
  });
});
