/**
 * Subscriptions source, curation and YouTube-account routes: blocks, Google OAuth connect + callback,
 * the subscription run (blocked channels, Shorts overrides, category overrides), digest, unsubscribe and playlists.
 * Uses fakes for the YouTube account and Google OAuth; nothing touches the network.
 */
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { startHarness, foundVideo, waitForRun, type TestHarness } from './helpers.mjs';
import { runDailyDigest } from '../jobs/daily-digest.job.mjs';

let h: TestHarness;
beforeAll(async () => {
  h = await startHarness();
}, 120000);
afterAll(async () => h.stop());

const json = async <T,>(res: Response): Promise<T> => (await res.json()) as T;

async function connect(code: string = 'ok', sub?: string): Promise<Response> {
  const { authUrl } = await json<{ authUrl: string }>(await h.call('POST', '/v1/subscriptions/connect', undefined, sub));
  const state = new URL(authUrl).searchParams.get('state') ?? '';
  return fetch(`${h.base}/oauth/google/callback?code=${code}&state=${encodeURIComponent(state)}`);
}

describe('blocks', () => {
  it('blocks, lists and unblocks videos and channels', async () => {
    expect((await h.call('POST', '/v1/blocks', { type: 'channel', id: 'chan-x', title: 'Chan X' })).status).toBe(201);
    expect((await h.call('POST', '/v1/blocks', { type: 'channel', id: 'chan-x', title: 'Chan X' })).status).toBe(201);
    expect((await h.call('POST', '/v1/blocks', { type: 'video', id: 'vid-x' })).status).toBe(201);
    const list = await json<{ type: string; id: string; title: string | null }[]>(await h.call('GET', '/v1/blocks'));
    expect(list.filter((b) => b.id === 'chan-x')).toHaveLength(1);
    expect(list.find((b) => b.id === 'vid-x')).toMatchObject({ type: 'video', title: null });
    expect((await h.call('DELETE', '/v1/blocks/channel/chan-x')).status).toBe(200);
    expect((await h.call('DELETE', '/v1/blocks/channel/chan-x')).status).toBe(404);
    expect((await h.call('DELETE', '/v1/blocks/video/vid-x')).status).toBe(200);
  });

  it('rejects an unknown type and needs a token', async () => {
    expect((await h.call('POST', '/v1/blocks', { type: 'playlist', id: 'x' })).status).toBe(400);
    expect((await fetch(`${h.base}/v1/blocks`)).status).toBe(401);
  });
});

describe('YouTube not connected', () => {
  it('reports disconnected and answers 409 for everything that needs the account', async () => {
    expect(await json(await h.call('GET', '/v1/subscriptions/status'))).toEqual({ connected: false, channelCount: null, lastRun: null });
    expect((await h.call('POST', '/v1/subscriptions/run')).status).toBe(409);
    expect((await h.call('POST', '/v1/channels/chan-a/unsubscribe')).status).toBe(409);
    expect((await h.call('POST', '/v1/queue/playlist', {})).status).toBe(409);
  });
});

describe('connecting YouTube', () => {
  it('returns a consent URL carrying a signed state', async () => {
    const { authUrl } = await json<{ authUrl: string }>(await h.call('POST', '/v1/subscriptions/connect'));
    expect(new URL(authUrl).searchParams.get('state')?.split('.')).toHaveLength(4);
  });

  it('rejects a forged state and a Google error', async () => {
    expect((await fetch(`${h.base}/oauth/google/callback?code=ok&state=forged.value.sig`)).status).toBe(400);
    expect((await fetch(`${h.base}/oauth/google/callback?error=access_denied&state=x`)).status).toBe(400);
  });

  it('handles a missing refresh token and a failed code exchange', async () => {
    expect((await connect('no-refresh')).status).toBe(400);
    expect((await connect('boom')).status).toBe(502);
    expect(await h.container.repos.oauthTokens.get('youtube:auth0|tester')).toBeNull();
  });

  it('stores the refresh token and shows the connected page', async () => {
    h.youtube.subscriptions = [
      { channelId: 'chan-a', channelTitle: 'Channel a', uploadsPlaylistId: 'UU-a' },
      { channelId: 'chan-b', channelTitle: 'Channel b', uploadsPlaylistId: 'UU-b' },
    ];
    const res = await connect('good');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('YouTube connected');
    const stored = await h.container.repos.oauthTokens.get('youtube:auth0|tester');
    expect(stored?.refreshToken).toBe('refresh-good');
    expect(await json(await h.call('GET', '/v1/subscriptions/status'))).toMatchObject({ connected: true, channelCount: 2, lastRun: null });
  });
});

describe('subscription run', () => {
  it('stores, ranks, categorizes and sends new uploads, skipping blocked and old ones', async () => {
    h.youtube.uploads = [
      foundVideo('a', 0.1), foundVideo('b', 0.2), foundVideo('c', 0.3), foundVideo('d', 0.3), foundVideo('f', 0.3), foundVideo('old', 3),
    ].map((v) => (v.videoId === 'c' ? { ...v, isShort: true } : v));
    await h.call('POST', '/v1/blocks', { type: 'channel', id: 'chan-d', title: 'Channel d' });
    await h.container.repos.overrides.upsertShort('auth0|tester', { videoId: 'f', channelId: 'chan-f', channelTitle: 'Channel f', title: 'Video f' });

    const res = await h.call('POST', '/v1/subscriptions/run');
    expect(res.status).toBe(202);
    const { runId } = await json<{ runId: string }>(res);
    const run = await waitForRun(h, runId);
    expect(run).toMatchObject({ source: 'subscription', status: 'success', discoveredCount: 4, shortlistedCount: 2, emailedCount: 2, ranker: 'local' });

    const vids = await json<{ videos: { videoId: string; source: string; isShort: boolean; parentCategory: string | null }[] }>(await h.call('GET', '/v1/videos?source=subscription&pageSize=100'));
    const byId = new Map(vids.videos.map((v) => [v.videoId, v]));
    expect([...byId.keys()].sort()).toEqual(['a', 'b', 'c', 'f']);
    expect(byId.get('f')?.isShort).toBe(true);
    expect(byId.get('a')).toMatchObject({ source: 'subscription', isShort: false, parentCategory: 'Making' });

    expect(h.notifier.sent).toHaveLength(1);
    expect(h.notifier.sent[0]?.subject).toBe('YouTube subscriptions digest');
    expect(h.notifier.sent[0]?.text).toContain('== Making ==');

    const status = await json<{ lastRun: { id: string } | null }>(await h.call('GET', '/v1/subscriptions/status'));
    expect(status.lastRun?.id).toBe(runId);
  });

  it('serves the latest digest grouped by category', async () => {
    const digest = await json<{ generatedAt: string | null; sections: { category: string; videos: { videoId: string; includedInEmail: boolean }[] }[] }>(
      await h.call('GET', '/v1/digest/latest?source=subscription'),
    );
    expect(digest.generatedAt).not.toBeNull();
    expect(digest.sections.map((s) => s.category)).toEqual(['Making']);
    expect(digest.sections[0]?.videos.map((v) => v.videoId).sort()).toEqual(['a', 'b']);
    const none = await json<{ sections: unknown[] }>(await h.call('GET', '/v1/digest/latest?source=topic'));
    expect(none.sections).toEqual([]);
    expect((await h.call('GET', '/v1/digest/latest?source=other')).status).toBe(400);
  });

  it('learns from a recategorize and a Short mark', async () => {
    expect((await h.call('PATCH', '/v1/videos/a/category', { parentCategory: 'Learning', subCategory: 'Tutorials' })).status).toBe(200);
    expect((await h.call('PATCH', '/v1/videos/b/short', { isShort: true })).status).toBe(200);
    expect((await h.call('PATCH', '/v1/videos/ghost/category', { parentCategory: 'X' })).status).toBe(404);
    const c = h.container.repos.overrides;
    expect((await c.categoryByVideo('auth0|tester')).get('a')).toEqual({ parentCategory: 'Learning', subCategory: 'Tutorials' });
    expect((await c.shorts('auth0|tester')).videoIds.has('b')).toBe(true);

    h.youtube.uploads = [foundVideo('a', 0), foundVideo('b', 0)];
    const { runId } = await json<{ runId: string }>(await h.call('POST', '/v1/subscriptions/run'));
    await waitForRun(h, runId);
    const vids = await json<{ videos: { videoId: string; isShort: boolean; parentCategory: string | null }[] }>(await h.call('GET', '/v1/videos?source=subscription&pageSize=100'));
    expect(vids.videos.find((v) => v.videoId === 'a')?.parentCategory).toBe('Learning');
    expect(vids.videos.find((v) => v.videoId === 'b')?.isShort).toBe(true);

    expect((await h.call('PATCH', '/v1/videos/b/short', { isShort: false })).status).toBe(200);
    expect((await c.shorts('auth0|tester')).videoIds.has('b')).toBe(false);
  });

  it('turns three Shorts from one channel into a channel hint, and two corrections into a category hint', async () => {
    const c = h.container.repos.overrides;
    for (const id of ['s1', 's2', 's3']) await c.upsertShort('auth0|tester', { videoId: id, channelId: null, channelTitle: 'Shorty', title: id });
    expect((await c.shorts('auth0|tester')).channelTitles.has('Shorty')).toBe(true);
    for (const id of ['k1', 'k2']) await c.upsertCategory('auth0|tester', { videoId: id, channelId: null, channelTitle: 'Kitchen', title: id }, 'Food', null);
    expect((await c.channelCategoryHints('auth0|tester'))['Kitchen']).toBe('Food');
  });

  it('runNow through the daily job runs topics then the subscription', async () => {
    h.youtube.uploads = [];
    const before = (await json<{ total?: number; count: number }>(await h.call('GET', '/v1/runs?pageSize=1'))).count;
    await runDailyDigest(h.container);
    const after = (await json<{ count: number }>(await h.call('GET', '/v1/runs?pageSize=1'))).count;
    expect(after).toBeGreaterThan(before);
  });
});

describe('topic digest', () => {
  it('lists the latest topic run in the digest', async () => {
    const topic = await json<{ id: string }>(await h.call('POST', '/v1/topics', { name: 'Digest Topic' }));
    await h.call('POST', `/v1/topics/${topic.id}/queries`, { queryText: 'digest topic' });
    h.search.videos = [foundVideo('t1', 0.1)];
    const { runId } = await json<{ runId: string }>(await h.call('POST', `/v1/topics/${topic.id}/search`));
    await waitForRun(h, runId);
    const digest = await json<{ sections: { category: string; videos: { videoId: string }[] }[] }>(await h.call('GET', '/v1/digest/latest?source=topic'));
    expect(digest.sections.flatMap((s) => s.videos.map((v) => v.videoId))).toContain('t1');
  });
});

describe('unsubscribe and playlists', () => {
  it('unsubscribes from a subscribed channel and 404s otherwise', async () => {
    expect((await h.call('POST', '/v1/channels/chan-a/unsubscribe')).status).toBe(200);
    expect(h.youtube.unsubscribed).toEqual(['chan-a']);
    expect((await h.call('POST', '/v1/channels/chan-zzz/unsubscribe')).status).toBe(404);
  });

  it('creates a private playlist from the queue in order', async () => {
    await connect('lister', 'auth0|lister');
    await h.call('POST', '/v1/queue', { videoId: 'b' }, 'auth0|lister');
    await h.call('POST', '/v1/queue', { videoId: 'a' }, 'auth0|lister');
    h.youtube.failAddFor = new Set(['a']);
    const res = await h.call('POST', '/v1/queue/playlist', { title: 'Watch later' }, 'auth0|lister');
    expect(res.status).toBe(201);
    expect(await json(res)).toEqual({ playlistId: 'PL1', url: 'https://www.youtube.com/playlist?list=PL1', added: 1 });
    expect(h.youtube.playlists[0]).toEqual({ id: 'PL1', title: 'Watch later', videoIds: ['b'] });
    h.youtube.failAddFor = new Set();
  });

  it('refuses an empty queue and defaults the title when none is given', async () => {
    // Each user connects their own YouTube account.
    expect((await h.call('POST', '/v1/queue/playlist', {}, 'auth0|nobody')).status).toBe(409);
    await connect('nobody', 'auth0|nobody');
    await connect('untitled', 'auth0|untitled');
    expect((await h.call('POST', '/v1/queue/playlist', {}, 'auth0|nobody')).status).toBe(400);
    await h.call('POST', '/v1/queue', { videoId: 'b' }, 'auth0|untitled');
    const res = await h.call('POST', '/v1/queue/playlist', undefined, 'auth0|untitled');
    expect(res.status).toBe(201);
    expect(h.youtube.playlists.at(-1)?.title).toMatch(/^Kavix Learning \d{4}-\d{2}-\d{2}$/);
  });
});
