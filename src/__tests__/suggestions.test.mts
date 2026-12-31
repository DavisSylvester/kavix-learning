/**
 * Phase 4 of AI-assisted search feedback: the tuner's query suggestions are saved per topic,
 * only the topic's owner sees and decides them (another user's request reads as missing), and users are asked "Tune this topic?"
 * after 3 dislikes since their last review.
 */
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { startHarness, foundVideo, FakeTuner, type TestHarness } from './helpers.mjs';

const OWNER = 'auth0|owner';
type Suggestion = { id: string; action: string; before: string | null; after: string | null; rationale: string; evidenceVideoIds: string[] };
type Panel = { suggestions: Suggestion[]; canDecide: boolean; tunePrompt: boolean; dislikesSinceReview: number; profile: { wants: string[] } | null };
type Topic = { id: string; queries: { id: string; queryText: string; isActive: boolean }[] };

let h: TestHarness;
const tuner = new FakeTuner();
let topic: Topic;
const panel = async (sub: string): Promise<Panel> => (await (await h.call('GET', `/v1/topics/${topic.id}/tuning`, undefined, sub)).json()) as Panel;
const getTopic = async (): Promise<Topic> => (await (await h.call('GET', `/v1/topics/${topic.id}`, undefined, OWNER)).json()) as Topic;

beforeAll(async () => {
  h = await startHarness({ tuner, sleep: async (): Promise<void> => undefined }, { OWNER_SUB: OWNER });
  topic = (await (await h.call('POST', '/v1/topics', { name: 'Suggest topic' }, OWNER)).json()) as Topic;
  await h.call('POST', `/v1/topics/${topic.id}/queries`, { queryText: 'aluminum extrusion' }, OWNER);
  await h.call('POST', `/v1/topics/${topic.id}/queries`, { queryText: 'extrusion news' }, OWNER);
  topic = await getTopic();
  for (const id of ['s1', 's2', 's3', 's4']) await h.container.repos.videos.upsertFound(foundVideo(id, 1, `Extrusion video ${id}`), 'topic');
  const [main, news] = topic.queries;
  tuner.result = {
    wants: ['Router builds'],
    avoids: ['News roundups'],
    refinedQuery: '',
    suggestions: [
      { action: 'add_exclusion', queryId: main?.id ?? null, after: 'review', rationale: 'Two review dislikes.' },
      { action: 'add', queryId: null, after: 'extrusion cnc router build', rationale: 'Liked router builds.' },
      { action: 'deactivate', queryId: news?.id ?? null, after: null, rationale: 'Every news video was off-topic.' },
    ],
  };
}, 120000);
afterAll(async () => h.stop());

describe('tune prompt', () => {
  it('asks after the third dislike, and a review resets the count', async () => {
    const vote = async (videoId: string): Promise<{ tunePrompt: boolean }> =>
      (await (await h.call('POST', '/v1/feedback', { videoId, verdict: 'down', reasons: ['off_topic'], topicId: topic.id }, OWNER)).json()) as { tunePrompt: boolean };
    expect((await vote('s1')).tunePrompt).toBe(false);
    expect((await vote('s2')).tunePrompt).toBe(false);
    expect((await vote('s3')).tunePrompt).toBe(true);
    expect((await panel(OWNER)).tunePrompt).toBe(true);
    const reviewed = (await (await h.call('POST', `/v1/topics/${topic.id}/tuning/reviewed`, undefined, OWNER)).json()) as Panel;
    expect(reviewed).toMatchObject({ tunePrompt: false, dislikesSinceReview: 0 });
  });
});

describe('query suggestions', () => {
  it('saves the tuner suggestions once, with the query text and evidence', async () => {
    await Bun.sleep(300);
    await h.call('POST', `/v1/topics/${topic.id}/tuning/run`, undefined, OWNER); // same suggestions again: no duplicates
    const p = await panel(OWNER);
    expect(p.suggestions.map((s) => s.action).sort()).toEqual(['add', 'add_exclusion', 'deactivate']);
    expect(p.suggestions.find((s) => s.action === 'add_exclusion')?.before).toBe('aluminum extrusion');
    expect(p.suggestions[0]?.evidenceVideoIds.length).toBeGreaterThan(0);
    expect(p.canDecide).toBe(true);
    expect((await h.call('GET', `/v1/topics/${topic.id}/tuning`, undefined, 'auth0|uma')).status).toBe(404);
  });

  it('only the owner decides, and accepting applies each change', async () => {
    const p = await panel(OWNER);
    const byAction = (a: string): string => p.suggestions.find((s) => s.action === a)?.id ?? '';
    expect((await h.call('POST', `/v1/suggestions/${byAction('add')}/accept`, undefined, 'auth0|uma')).status).toBe(404);

    for (const a of ['add_exclusion', 'add', 'deactivate']) {
      expect((await h.call('POST', `/v1/suggestions/${byAction(a)}/accept`, undefined, OWNER)).status).toBe(200);
    }
    expect((await h.call('POST', `/v1/suggestions/${byAction('add')}/accept`, undefined, OWNER)).status).toBe(409);

    const t = await getTopic();
    expect(t.queries.map((q) => q.queryText)).toContain('aluminum extrusion -review');
    expect(t.queries.map((q) => q.queryText)).toContain('extrusion cnc router build');
    expect(t.queries.find((q) => q.queryText === 'extrusion news')?.isActive).toBe(false);
    expect((await panel(OWNER)).suggestions).toEqual([]);
  });

  it('a rejected idea is not proposed again right away', async () => {
    tuner.result = { wants: [], avoids: [], refinedQuery: '', suggestions: [{ action: 'add', queryId: null, after: 'extrusion vlog', rationale: 'r' }] };
    await h.call('POST', `/v1/topics/${topic.id}/tuning/run`, undefined, OWNER);
    const s = (await panel(OWNER)).suggestions.find((x) => x.after === 'extrusion vlog');
    expect(s).toBeDefined();
    expect((await h.call('POST', `/v1/suggestions/${s?.id ?? ''}/reject`, undefined, OWNER)).status).toBe(200);
    await h.call('POST', `/v1/topics/${topic.id}/tuning/run`, undefined, OWNER);
    expect((await panel(OWNER)).suggestions.find((x) => x.after === 'extrusion vlog')).toBeUndefined();
    expect((await h.call('POST', '/v1/suggestions/not-an-id/accept', undefined, OWNER)).status).toBe(404);
  });
});
