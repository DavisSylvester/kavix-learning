/**
 * Each user has their own feed, and the admin invites people from the Manage page.
 * Covers: topics, runs, videos, digest, blocks and stats are private to their owner; the daily job runs every
 * user's topics but only the admin's go out by email/Telegram; owner aliases share the admin's feed; the invite
 * API (Google and email/password), revoking (the API refuses at once, Auth0 blocks), restoring, and the
 * shared-secret check the Auth0 Action calls. In-memory MongoDB, real JWT checks, fake Auth0 Management API.
 */
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { startHarness, foundVideo, waitForRun, FakeAuth0Admin, type TestHarness } from './helpers.mjs';
import { runDailyDigest } from '../jobs/daily-digest.job.mjs';

const ADMIN = 'auth0|admin';
const ADMIN_PHONE = 'google-oauth2|admin-phone';
const ALICE = 'google-oauth2|alice';
const BOB = 'auth0|bob';
const SECRET = 'check-secret-0123456789';

let h: TestHarness;
const auth0 = new FakeAuth0Admin();
const json = async <T,>(res: Response): Promise<T> => (await res.json()) as T;

beforeAll(async () => {
  h = await startHarness({ auth0Admin: auth0 }, { OWNER_SUB: `${ADMIN}, ${ADMIN_PHONE}`, ACCESS_CHECK_SECRET: SECRET, WEB_BASE_URL: 'https://app.example' });
}, 120000);
afterAll(async () => h.stop());

/** Creates a topic for `sub` and runs one search of it. */
async function topicWithRun(sub: string, name: string, videoIds: string[]): Promise<{ topicId: string; runId: string }> {
  const topic = await json<{ id: string; ownerId: string }>(await h.call('POST', '/v1/topics', { name }, sub));
  expect(topic.ownerId).toBe(sub);
  await h.call('POST', `/v1/topics/${topic.id}/queries`, { queryText: name.toLowerCase() }, sub);
  h.search.videos = videoIds.map((id) => foundVideo(id, 0.2));
  const { runId } = await json<{ runId: string }>(await h.call('POST', `/v1/topics/${topic.id}/search`, undefined, sub));
  await waitForRun(h, runId, 10000, sub);
  return { topicId: topic.id, runId };
}

describe('each user has their own feed', () => {
  let alice: { topicId: string; runId: string };

  it('keeps topics, runs, videos and the digest private to their owner', async () => {
    alice = await topicWithRun(ALICE, 'Alice lathe', ['al1', 'al2']);

    const aliceTopics = await json<{ data: { id: string }[] }>(await h.call('GET', '/v1/topics', undefined, ALICE));
    expect(aliceTopics.data.map((t) => t.id)).toEqual([alice.topicId]);
    const aliceVideos = await json<{ videos: { videoId: string }[] }>(await h.call('GET', '/v1/videos?pageSize=50', undefined, ALICE));
    expect(aliceVideos.videos.map((v) => v.videoId).sort()).toEqual(['al1', 'al2']);

    // Bob is a new user: an empty app, and Alice's things read as missing.
    expect((await json<{ data: unknown[] }>(await h.call('GET', '/v1/topics', undefined, BOB))).data).toEqual([]);
    expect((await json<{ videos: unknown[] }>(await h.call('GET', '/v1/videos', undefined, BOB))).videos).toEqual([]);
    expect((await json<{ videos: unknown[] }>(await h.call('GET', `/v1/videos?topicId=${alice.topicId}`, undefined, BOB))).videos).toEqual([]);
    expect((await json<{ data: unknown[] }>(await h.call('GET', '/v1/runs', undefined, BOB))).data).toEqual([]);
    expect((await json<{ sections: unknown[] }>(await h.call('GET', '/v1/digest/latest', undefined, BOB))).sections).toEqual([]);
    expect((await h.call('GET', `/v1/topics/${alice.topicId}`, undefined, BOB)).status).toBe(404);
    expect((await h.call('GET', `/v1/runs/${alice.runId}`, undefined, BOB)).status).toBe(404);
    expect((await h.call('GET', `/v1/runs/${alice.runId}/videos`, undefined, BOB)).status).toBe(404);
    expect((await h.call('POST', `/v1/topics/${alice.topicId}/search`, undefined, BOB)).status).toBe(404);

    const digest = await json<{ sections: { videos: { videoId: string }[] }[] }>(await h.call('GET', '/v1/digest/latest', undefined, ALICE));
    expect(digest.sections.flatMap((s) => s.videos.map((v) => v.videoId))).toContain('al1');
  });

  it('does not let another user change, delete or recategorize what is not theirs', async () => {
    const queryId = (await json<{ queries: { id: string }[] }>(await h.call('GET', `/v1/topics/${alice.topicId}`, undefined, ALICE))).queries[0]?.id ?? '';
    expect((await h.call('PATCH', `/v1/topics/${alice.topicId}`, { name: 'Hijacked' }, BOB)).status).toBe(404);
    expect((await h.call('POST', `/v1/topics/${alice.topicId}/queries`, { queryText: 'spam' }, BOB)).status).toBe(404);
    expect((await h.call('PUT', `/v1/queries/${queryId}`, { queryText: 'spam', priority: 1 }, BOB)).status).toBe(404);
    expect((await h.call('PATCH', `/v1/queries/${queryId}/toggle`, { isActive: false }, BOB)).status).toBe(404);
    expect((await h.call('DELETE', `/v1/queries/${queryId}`, undefined, BOB)).status).toBe(404);
    expect((await h.call('DELETE', `/v1/topics/${alice.topicId}`, undefined, BOB)).status).toBe(404);
    expect((await h.call('PATCH', '/v1/videos/al1/category', { parentCategory: 'Spam' }, BOB)).status).toBe(404);
    expect((await h.call('PATCH', '/v1/videos/al1/short', { isShort: true }, BOB)).status).toBe(404);

    const topic = await json<{ name: string; queries: { queryText: string; isActive: boolean }[] }>(await h.call('GET', `/v1/topics/${alice.topicId}`, undefined, ALICE));
    expect(topic.name).toBe('Alice lathe');
    expect(topic.queries).toEqual([expect.objectContaining({ queryText: 'alice lathe', isActive: true })]);
  });

  it('keeps blocks and stats per user', async () => {
    expect((await h.call('POST', '/v1/blocks', { type: 'video', id: 'al1', title: null }, ALICE)).status).toBe(201);
    expect((await json<{ id: string }[]>(await h.call('GET', '/v1/blocks', undefined, ALICE))).map((b) => b.id)).toEqual(['al1']);
    expect(await json(await h.call('GET', '/v1/blocks', undefined, BOB))).toEqual([]);
    const aliceVideos = await json<{ videos: { videoId: string }[] }>(await h.call('GET', '/v1/videos', undefined, ALICE));
    expect(aliceVideos.videos.map((v) => v.videoId)).toEqual(['al2']);
    // Bob blocking the same video is his own entry (the old shared unique index would refuse it).
    expect((await h.call('POST', '/v1/blocks', { type: 'video', id: 'al1', title: null }, BOB)).status).toBe(201);
    expect((await h.call('DELETE', '/v1/blocks/video/al1', undefined, BOB)).status).toBe(200);
    expect((await json<{ id: string }[]>(await h.call('GET', '/v1/blocks', undefined, ALICE))).map((b) => b.id)).toEqual(['al1']);

    const aliceStats = await json<{ totalTopics: number; totalVideos: number }>(await h.call('GET', '/v1/stats', undefined, ALICE));
    expect(aliceStats).toMatchObject({ totalTopics: 1, totalVideos: 2 });
    expect(await json(await h.call('GET', '/v1/stats', undefined, BOB))).toMatchObject({ totalTopics: 0, totalVideos: 0, runsToday: 0 });
  });

  it('two users finding the same video each keep it in their own feed', async () => {
    await topicWithRun(BOB, 'Bob lathe', ['al2', 'bo1']);
    const bob = await json<{ videos: { videoId: string }[] }>(await h.call('GET', '/v1/videos', undefined, BOB));
    expect(bob.videos.map((v) => v.videoId).sort()).toEqual(['al2', 'bo1']);
    expect((await h.call('DELETE', '/v1/videos/al2', undefined, BOB)).status).toBe(200);
    const alice = await json<{ videos: { videoId: string }[] }>(await h.call('GET', '/v1/videos', undefined, ALICE));
    expect(alice.videos.map((v) => v.videoId)).toEqual(['al2']);
  });

  it('runs every user\'s topics daily, and only the admin\'s digest goes out by email/Telegram', async () => {
    h.notifier.sent = [];
    await topicWithRun(ADMIN, 'Admin lathe', ['ad1']);
    await topicWithRun(ALICE, 'Alice mill', ['al3']);
    const subjects = h.notifier.sent.map((s) => s.subject);
    expect(subjects).toContain('Admin lathe daily digest');
    expect(subjects).not.toContain('Alice mill daily digest');

    const runCount = async (sub: string): Promise<number> => (await json<{ count: number }>(await h.call('GET', '/v1/runs?pageSize=1', undefined, sub))).count;
    const before = await Promise.all([ALICE, BOB, ADMIN].map(runCount));
    await runDailyDigest(h.container);
    const after = await Promise.all([ALICE, BOB, ADMIN].map(runCount));
    expect(after[0]).toBe((before[0] ?? 0) + 2);
    expect(after[1]).toBe((before[1] ?? 0) + 1);
    expect(after[2]).toBe((before[2] ?? 0) + 1);
  });

  it('the admin\'s other sign-ins share the admin\'s feed', async () => {
    const me = await json<{ sub: string; isAdmin: boolean }>(await h.call('GET', '/v1/me', undefined, ADMIN_PHONE));
    expect(me).toMatchObject({ sub: ADMIN, isAdmin: true });
    const topics = await json<{ data: { name: string }[] }>(await h.call('GET', '/v1/topics', undefined, ADMIN_PHONE));
    expect(topics.data.map((t) => t.name)).toEqual(['Admin lathe']);
  });
});

describe('inviting people', () => {
  it('only the admin manages users', async () => {
    expect(await json(await h.call('GET', '/v1/me', undefined, BOB))).toMatchObject({ sub: BOB, isAdmin: false });
    expect((await h.call('GET', '/v1/admin/invites', undefined, BOB)).status).toBe(403);
    expect((await h.call('POST', '/v1/admin/invites', { email: 'x@example.com', method: 'google' }, BOB)).status).toBe(403);
    expect((await h.call('DELETE', '/v1/admin/invites/x@example.com', undefined, BOB)).status).toBe(403);
    expect((await h.call('GET', '/v1/admin/invites')).status).toBe(403);
  });

  it('invites a Google user, refuses duplicates and bad emails', async () => {
    const res = await h.call('POST', '/v1/admin/invites', { email: ' Carol@Example.com ', name: 'Carol', method: 'google' }, ADMIN);
    expect(res.status).toBe(201);
    expect(await json(res)).toMatchObject({ invite: { email: 'carol@example.com', name: 'Carol', method: 'google', status: 'active', lastSeenAt: null }, setPasswordUrl: null });
    expect((await h.call('POST', '/v1/admin/invites', { email: 'carol@example.com', method: 'google' }, ADMIN)).status).toBe(409);
    expect((await h.call('POST', '/v1/admin/invites', { email: 'not-an-email', method: 'google' }, ADMIN)).status).toBe(400);
    expect((await h.call('POST', '/v1/admin/invites', { email: 'x@example.com', method: 'fax' }, ADMIN)).status).toBe(400);
    const list = await json<{ data: { email: string }[]; passwordInvites: boolean }>(await h.call('GET', '/v1/admin/invites', undefined, ADMIN));
    expect(list.data.map((i) => i.email)).toEqual(['carol@example.com']);
    expect(list.passwordInvites).toBe(true);
  });

  it('creates an Auth0 user and a set-password link for an email/password invite', async () => {
    const res = await h.call('POST', '/v1/admin/invites', { email: 'dan@example.com', method: 'password' }, ADMIN);
    expect(res.status).toBe(201);
    const body = await json<{ setPasswordUrl: string }>(res);
    expect(auth0.users.get('dan@example.com')).toBe('auth0|created-1');
    expect(body.setPasswordUrl).toContain(encodeURIComponent('https://app.example/login'));

    const again = await json<{ setPasswordUrl: string }>(await h.call('POST', '/v1/admin/invites/dan@example.com/password-link', undefined, ADMIN));
    expect(again.setPasswordUrl).toContain('ticket=');
    expect((await h.call('POST', '/v1/admin/invites/carol@example.com/password-link', undefined, ADMIN)).status).toBe(400);
    expect((await h.call('POST', '/v1/admin/invites/nobody@example.com/password-link', undefined, ADMIN)).status).toBe(404);
  });

  it('answers 503 for a password invite when no Management API client is configured', async () => {
    auth0.enabled = false;
    try {
      expect((await h.call('POST', '/v1/admin/invites', { email: 'erin@example.com', method: 'password' }, ADMIN)).status).toBe(503);
      expect((await h.call('POST', '/v1/admin/invites', { email: 'erin@example.com', method: 'google' }, ADMIN)).status).toBe(201);
    } finally {
      auth0.enabled = true;
    }
  });

  it('records when an invited user first signs in', async () => {
    const carol = 'google-oauth2|carol';
    expect((await h.callAs(carol, 'carol@example.com', 'GET', '/v1/topics')).status).toBe(200);
    const list = await json<{ data: { email: string; lastSeenAt: string | null }[] }>(await h.call('GET', '/v1/admin/invites', undefined, ADMIN));
    expect(list.data.find((i) => i.email === 'carol@example.com')?.lastSeenAt).not.toBeNull();
  });

  it('revoking refuses the user at once and blocks them in Auth0; inviting again restores them', async () => {
    const dan = 'auth0|created-1';
    expect((await h.callAs(dan, 'dan@example.com', 'GET', '/v1/topics')).status).toBe(200);
    const revoked = await h.call('DELETE', '/v1/admin/invites/dan@example.com', undefined, ADMIN);
    expect(revoked.status).toBe(200);
    expect(await json(revoked)).toMatchObject({ invite: { status: 'revoked' }, auth0Blocked: true });
    expect(auth0.blocked.get(dan)).toBe(true);
    expect((await h.callAs(dan, 'dan@example.com', 'GET', '/v1/topics')).status).toBe(401);
    expect((await h.call('DELETE', '/v1/admin/invites/dan@example.com', undefined, ADMIN)).status).toBe(404);

    expect((await h.call('POST', '/v1/admin/invites', { email: 'dan@example.com', method: 'password' }, ADMIN)).status).toBe(201);
    expect(auth0.blocked.get(dan)).toBe(false);
    expect((await h.callAs(dan, 'dan@example.com', 'GET', '/v1/topics')).status).toBe(200);
  });

  it('the admin cannot be locked out by an invite of their own email', async () => {
    await h.call('POST', '/v1/admin/invites', { email: 'admin@example.com', method: 'google' }, ADMIN);
    await h.call('DELETE', '/v1/admin/invites/admin@example.com', undefined, ADMIN);
    expect((await h.callAs(ADMIN, 'admin@example.com', 'GET', '/v1/me')).status).toBe(200);
  });
});

describe('the Auth0 Action access check', () => {
  const check = async (email: string, secret: string | null): Promise<Response> =>
    fetch(`${h.base}/v1/access/check`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(secret !== null ? { 'x-access-check-secret': secret } : {}) },
      body: JSON.stringify({ email }),
    });

  it('needs the shared secret', async () => {
    expect((await check('carol@example.com', null)).status).toBe(401);
    expect((await check('carol@example.com', 'wrong')).status).toBe(401);
  });

  it('allows invited emails only', async () => {
    expect(await json(await check('CAROL@example.com', SECRET))).toEqual({ allowed: true });
    expect(await json(await check('stranger@example.com', SECRET))).toEqual({ allowed: false });
    await h.call('DELETE', '/v1/admin/invites/carol@example.com', undefined, ADMIN);
    expect(await json(await check('carol@example.com', SECRET))).toEqual({ allowed: false });
  });
});

describe('people refused at sign-in', () => {
  const check = async (email: string): Promise<{ allowed: boolean }> => json(await fetch(`${h.base}/v1/access/check`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-access-check-secret': SECRET },
    body: JSON.stringify({ email }),
  }));
  type Requests = { data: { email: string; attempts: number }[] };

  it('already holds the refusals from the access-check tests (a stranger, and revoked carol)', async () => {
    const list = await json<Requests>(await h.call('GET', '/v1/admin/access-requests', undefined, ADMIN));
    expect(list.data.map((r) => r.email).sort()).toEqual(['carol@example.com', 'stranger@example.com']);
    for (const r of list.data) expect((await h.call('DELETE', `/v1/admin/access-requests/${r.email}`, undefined, ADMIN)).status).toBe(200);
  });

  it('lists refused emails with their attempt count, newest first, for the admin only', async () => {
    await check('Frank@Example.com');
    await check('frank@example.com');
    await check('gina@example.com');
    const list = await json<Requests>(await h.call('GET', '/v1/admin/access-requests', undefined, ADMIN));
    expect(list.data.map((r) => [r.email, r.attempts])).toEqual([['gina@example.com', 1], ['frank@example.com', 2]]);
    expect((await h.call('GET', '/v1/admin/access-requests', undefined, BOB)).status).toBe(403);
    expect((await h.call('DELETE', '/v1/admin/access-requests/gina@example.com', undefined, BOB)).status).toBe(403);
  });

  it('dismissing hides a request until that person tries again', async () => {
    expect((await h.call('DELETE', '/v1/admin/access-requests/gina@example.com', undefined, ADMIN)).status).toBe(200);
    expect((await h.call('DELETE', '/v1/admin/access-requests/gina@example.com', undefined, ADMIN)).status).toBe(404);
    let list = await json<Requests>(await h.call('GET', '/v1/admin/access-requests', undefined, ADMIN));
    expect(list.data.map((r) => r.email)).toEqual(['frank@example.com']);
    await check('gina@example.com');
    list = await json<Requests>(await h.call('GET', '/v1/admin/access-requests', undefined, ADMIN));
    expect(list.data.find((r) => r.email === 'gina@example.com')?.attempts).toBe(2);
  });

  it('inviting someone answers their request, and invited emails are not recorded', async () => {
    expect((await h.call('POST', '/v1/admin/invites', { email: 'frank@example.com', method: 'google' }, ADMIN)).status).toBe(201);
    expect(await check('frank@example.com')).toEqual({ allowed: true });
    const list = await json<Requests>(await h.call('GET', '/v1/admin/access-requests', undefined, ADMIN));
    expect(list.data.map((r) => r.email)).toEqual(['gina@example.com']);
  });
});

describe('without an access-check secret', () => {
  let plain: TestHarness;
  beforeAll(async () => {
    plain = await startHarness();
  }, 120000);
  afterAll(async () => plain.stop());

  it('the route does not exist, and with no admin configured everyone manages users (development)', async () => {
    const res = await fetch(`${plain.base}/v1/access/check`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'a@b.co' }) });
    expect(res.status).toBe(404);
    expect(await json(await plain.call('GET', '/v1/me'))).toMatchObject({ isAdmin: true });
  });
});
