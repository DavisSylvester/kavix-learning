/** Ranking fallback rules: local first; Claude only when local can't be reached; bad replies retry, not fall back. */
import { describe, it, expect } from 'bun:test';
import { RankingService } from '../ranking/ranking.service.mjs';
import { LocalAiRanker } from '../ranking/local-ai.ranker.mjs';
import { parseRankingReply } from '../ranking/prompt.mjs';
import { RankerUnavailableError } from '../errors/index.mjs';
import { FakeRanker } from './helpers.mjs';
import type { IRankInput } from '../interfaces/index.mjs';

const input: IRankInput[] = [{ videoId: 'v1', title: 'T', description: 'D', channelTitle: null, searchContext: 'ctx' }];
const hints = { knownCategories: [], channelCategoryHints: {} };

describe('RankingService', () => {
  it('uses the local ranker when it is up', async () => {
    const local = new FakeRanker('local');
    const claude = new FakeRanker('claude');
    const s = await new RankingService(local, claude).startSession();
    await s.rankBatch(input, hints);
    expect(s.provider).toBe('local');
    expect(claude.calls).toBe(0);
  });

  it('uses Claude for the whole run when local is down at the start', async () => {
    const local = new FakeRanker('local');
    local.available = false;
    const claude = new FakeRanker('claude');
    const s = await new RankingService(local, claude).startSession();
    await s.rankBatch(input, hints);
    expect(s.provider).toBe('claude');
    expect(local.calls).toBe(0);
  });

  it('switches to Claude mid-run when local becomes unreachable', async () => {
    const local = new FakeRanker('local');
    const claude = new FakeRanker('claude');
    const s = await new RankingService(local, claude).startSession();
    local.failWith = new RankerUnavailableError('local', 'ECONNREFUSED');
    const res = await s.rankBatch(input, hints);
    expect(res[0]?.reason).toContain('claude');
    expect(s.provider).toBe('claude');
    expect(s.note).toContain('mid-run');
  });

  it('retries a bad local reply once and does not fall back', async () => {
    const local = new FakeRanker('local');
    const claude = new FakeRanker('claude');
    const s = await new RankingService(local, claude).startSession();
    local.failWith = new Error('invalid JSON');
    await expect(s.rankBatch(input, hints)).rejects.toThrow('invalid JSON');
    expect(local.calls).toBe(2);
    expect(claude.calls).toBe(0);
  });

  it('never calls Claude when the fallback is turned off', async () => {
    const local = new FakeRanker('local');
    local.available = false;
    const s = await new RankingService(local, null).startSession();
    expect(s.provider).toBe('local');
    expect(s.note).toContain('no fallback');
  });
});

describe('LocalAiRanker', () => {
  const reply = { results: [{ videoId: 'v1', isEnglish: true, relevanceScore: 12, summary: 's', reason: 'r', tags: ['a'], parentCategory: 'P', subCategory: 'S' }] };

  it('lists models, then asks for structured output and clamps scores', async () => {
    const paths: string[] = [];
    const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
      const path = new URL(String(url)).pathname;
      paths.push(path);
      if (path === '/v1/models') return Response.json({ data: [{ id: 'model-a' }] });
      const body = JSON.parse(String(init?.body)) as { model: string; response_format: { type: string } };
      expect(body.model).toBe('model-a');
      expect(body.response_format.type).toBe('json_schema');
      return Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] });
    }) as typeof fetch;
    const r = new LocalAiRanker({ baseUrl: 'http://local', model: '', timeoutMs: 1000, fetchFn });
    const out = await r.rankBatch(input, hints);
    expect(out[0]?.relevanceScore).toBe(10);
    expect(paths).toEqual(['/v1/models', '/v1/chat/completions']);
  });

  it('treats connection errors and 5xx as unavailable', async () => {
    const refused = new LocalAiRanker({ baseUrl: 'http://local', model: 'm', timeoutMs: 1000, fetchFn: (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch });
    await expect(refused.rankBatch(input, hints)).rejects.toBeInstanceOf(RankerUnavailableError);
    expect(await refused.isAvailable()).toBe(true);

    const down = new LocalAiRanker({ baseUrl: 'http://local', model: '', timeoutMs: 1000, fetchFn: (async () => new Response('x', { status: 503 })) as unknown as typeof fetch });
    expect(await down.isAvailable()).toBe(false);
  });
});

describe('parseRankingReply', () => {
  it('accepts fenced JSON, drops unknown and duplicate ids', () => {
    const text = '```json\n{"results":[{"videoId":"v1","isEnglish":true,"relevanceScore":5,"summary":"s","reason":"r","tags":[],"parentCategory":"P","subCategory":"S"},{"videoId":"zz","isEnglish":true,"relevanceScore":5,"summary":"s","reason":"r","tags":[],"parentCategory":"P","subCategory":"S"}]}\n```';
    expect(parseRankingReply(text, input).map((r) => r.videoId)).toEqual(['v1']);
  });

  it('rejects replies that do not match the schema', () => {
    expect(() => parseRankingReply('{"results":[{"videoId":"v1"}]}', input)).toThrow();
  });
});
