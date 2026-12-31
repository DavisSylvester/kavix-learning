/**
 * Phase 3 of AI-assisted search feedback: after a dislike, the tuner's refined query runs once
 * (one page), and the best new videos become that user's "Better picks". Quota guard math too.
 */
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { startHarness, foundVideo, FakeTuner, type TestHarness } from './helpers.mjs';
import { quotaDay } from '../repository/quota-ledger.repository.mjs';
import { QuotaGuard, REFINE_COST, RESERVE_BUFFER } from '../tuning/quota-guard.mjs';

type Panel = {
  betterPicks: { videoId: string; becauseOf: { videoId: string } | null; query: string }[];
  refine: { refinesToday: number; cap: number; allowed: boolean };
};

let h: TestHarness;
const tuner = new FakeTuner();
let topicId = '';
const panel = async (sub: string): Promise<Panel> => (await (await h.call('GET', `/v1/topics/${topicId}/tuning`, undefined, sub)).json()) as Panel;

beforeAll(async () => {
  h = await startHarness({ tuner, sleep: async (): Promise<void> => undefined });
  const topic = (await (await h.call('POST', '/v1/topics', { name: 'Refine topic', maxAgeDays: 365 }, 'auth0|rae')).json()) as { id: string };
  topicId = topic.id;
  await h.call('POST', `/v1/topics/${topicId}/queries`, { queryText: 'aluminum extrusion' }, 'auth0|rae');
  await h.container.repos.videos.upsertFound(foundVideo('bad1', 2, 'Extrusion basics for beginners'), 'topic');
  // What the refined search will "find".
  h.search.videos = [
    foundVideo('new1', 3, 'Extrusion CNC router build'),
    foundVideo('new2', 4, 'Extrusion frame build log'),
    foundVideo('bad1', 2, 'Extrusion basics for beginners'),
    { ...foundVideo('hid1', 3, 'Hidden channel build'), channelId: 'blocked-chan' },
  ];
}, 120000);
afterAll(async () => h.stop());

describe('quota', () => {
  it('quota days follow Pacific time', () => {
    // 07:30 UTC on Jan 2 is still Jan 1 in Los Angeles.
    expect(quotaDay(new Date('2027-01-02T07:30:00Z'))).toBe('2027-01-01');
    expect(quotaDay(new Date('2027-01-02T08:30:00Z'))).toBe('2027-01-02');
  });

  it('holds quota back for the daily runs and caps refines', async () => {
    const ledger = h.container.repos.quotaLedger;
    const guard = new QuotaGuard(ledger, h.container.repos.topics, 2, 10000);
    const fresh = await guard.status();
    expect(fresh.allowed).toBe(true);
    expect(fresh.reserve).toBe(1 * 200 + RESERVE_BUFFER);

    // Use up everything except the reserve: the next refine would cut into it.
    await ledger.record(10000 - fresh.reserve - REFINE_COST + 1 - fresh.used);
    expect((await guard.status()).reason).toBe('quota held back for the daily runs');

    const capped = new QuotaGuard(ledger, h.container.repos.topics, 0, 1_000_000);
    expect((await capped.status()).reason).toContain('cap');
  });
});

describe('refine and Better picks', () => {
  it('a dislike runs one single-page refined search and offers new, unjudged, unhidden videos', async () => {
    // Fresh quota for this test: the guard reads today's ledger, so give the topic room.
    await h.container.mongo.collections.quotaLedger.deleteMany({});
    await h.container.repos.taste.addHard('auth0|rae', 'global', 'channel_block', 'blocked-chan', 'x');
    await h.call('POST', '/v1/feedback', { videoId: 'bad1', verdict: 'down', reasons: ['too_basic'], topicId }, 'auth0|rae');
    // The debounced tune and refine run in the background (sleep is stubbed).
    await Bun.sleep(400);

    const p = await panel('auth0|rae');
    const ids = p.betterPicks.map((b) => b.videoId);
    expect(ids).toContain('new1');
    expect(ids).toContain('new2');
    expect(ids).not.toContain('bad1');
    expect(ids).not.toContain('hid1');
    expect(p.betterPicks[0]?.becauseOf?.videoId).toBe('bad1');
    expect(p.betterPicks[0]?.query).toBe('aluminum extrusion cnc build -review');
    expect(h.search.calls.at(-1)).toMatchObject({ queryText: 'aluminum extrusion cnc build -review', maxPages: 1 });
    expect(p.refine.refinesToday).toBeGreaterThanOrEqual(1);

    // Another user cannot open this topic's panel at all.
    expect((await h.call('GET', `/v1/topics/${topicId}/tuning`, undefined, 'auth0|other')).status).toBe(404);
  });

  it('judging or dismissing a pick removes it from the section', async () => {
    await h.call('POST', '/v1/feedback', { videoId: 'new1', verdict: 'up', topicId }, 'auth0|rae');
    expect((await h.call('POST', `/v1/topics/${topicId}/better-picks/new2/dismiss`, undefined, 'auth0|rae')).status).toBe(200);
    expect((await h.call('POST', `/v1/topics/${topicId}/better-picks/new2/dismiss`, undefined, 'auth0|rae')).status).toBe(404);
    expect((await panel('auth0|rae')).betterPicks.map((b) => b.videoId)).toEqual([]);
  });

  it('a like does not trigger a refined search', async () => {
    const before = h.search.calls.length;
    await h.call('POST', `/v1/topics/${topicId}/tuning/run`, undefined, 'auth0|rae');
    expect(h.search.calls.length).toBe(before);
  });
});
