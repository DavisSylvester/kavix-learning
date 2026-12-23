/** The pieces that let the app run on Lambda: job dispatch, the worker, the origin check and secret loading. */
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { InProcessJobDispatcher } from '../jobs/in-process-dispatcher.mjs';
import { LambdaJobDispatcher } from '../jobs/lambda-dispatcher.mjs';
import { mergeSecretJson } from '../config/aws-secret.mjs';
import { originMatches } from '../api/plugins/origin-verify.plugin.mjs';
import type { IJobDispatcher, ILambdaInvoker } from '../interfaces/index.mjs';
import type { Job } from '../types/index.mjs';
import { startHarness, foundVideo, waitForRun, type TestHarness } from './helpers.mjs';

class RecordingInvoker implements ILambdaInvoker {

  public calls: { functionName: string; payload: string }[] = [];

  public constructor(private readonly statusCode: number) {}

  public async invokeAsync(functionName: string, payload: string): Promise<number> {
    this.calls.push({ functionName, payload });
    return this.statusCode;
  }
}

/** Keeps jobs instead of running them, like the Lambda dispatcher does from the API's point of view. */
class QueueingDispatcher implements IJobDispatcher {

  public readonly mode: string = 'test-queue';
  public jobs: Job[] = [];

  public async dispatch(job: Job, _local: () => Promise<void>): Promise<void> {
    this.jobs.push(job);
  }
}

class FailingDispatcher implements IJobDispatcher {

  public readonly mode: string = 'test-failing';

  public async dispatch(_job: Job, _local: () => Promise<void>): Promise<void> {
    throw new Error('invoke denied');
  }
}

describe('dispatchers', () => {
  it('in-process runs the local function', async () => {
    let ran = false;
    await new InProcessJobDispatcher().dispatch({ type: 'daily' }, async (): Promise<void> => {
      ran = true;
    });
    await Bun.sleep(0);
    expect(ran).toBe(true);
  });

  it('lambda sends the job as JSON to the worker and never runs it locally', async () => {
    const invoker = new RecordingInvoker(202);
    let ran = false;
    await new LambdaJobDispatcher(invoker, 'kavix-learning-worker-prod').dispatch(
      { type: 'topic', runId: 'r1', topicId: 't1', publishedAfter: '2025-12-23T00:00:00.000Z' },
      async (): Promise<void> => {
        ran = true;
      },
    );
    expect(ran).toBe(false);
    expect(invoker.calls).toHaveLength(1);
    expect(invoker.calls[0]?.functionName).toBe('kavix-learning-worker-prod');
    expect(JSON.parse(invoker.calls[0]?.payload ?? '{}')).toEqual({ type: 'topic', runId: 'r1', topicId: 't1', publishedAfter: '2025-12-23T00:00:00.000Z' });
  });

  it('lambda throws when the invoke is not accepted', async () => {
    const dispatch = new LambdaJobDispatcher(new RecordingInvoker(500), 'w').dispatch({ type: 'daily' }, async (): Promise<void> => undefined);
    expect(dispatch).rejects.toThrow('Worker invoke returned 500');
  });
});

describe('mergeSecretJson', () => {
  it('copies non-empty string values and keeps values already set', () => {
    const target: Record<string, string | undefined> = { KEEP: 'mine' };
    const copied = mergeSecretJson(JSON.stringify({ A: 'a', KEEP: 'theirs', EMPTY: '', NUM: 3 }), target);
    expect(copied).toBe(1);
    expect(target).toEqual({ KEEP: 'mine', A: 'a' });
  });
});

describe('originMatches', () => {
  it('accepts only the exact value', () => {
    expect(originMatches('abc123', 'abc123')).toBe(true);
    expect(originMatches('abc123', 'abc124')).toBe(false);
    expect(originMatches('abc123', 'abc')).toBe(false);
    expect(originMatches('abc123', null)).toBe(false);
  });
});

describe('API with a remote worker', () => {
  let h: TestHarness;
  const dispatcher = new QueueingDispatcher();

  beforeAll(async () => {
    h = await startHarness({ dispatcher });
  });
  afterAll(async () => {
    await h.stop();
  });

  it('a search answers 202 with the run queued, and the worker finishes it', async () => {
    h.search.videos = [foundVideo('w1', 3, 'Aluminum extrusion workbench build')];
    const t = (await (await h.call('POST', '/v1/topics', { name: 'Worker topic', maxAgeDays: 365 })).json()) as { id: string };
    await h.call('POST', `/v1/topics/${t.id}/queries`, { queryText: 'aluminum workbench', priority: 1 });

    const res = await h.call('POST', `/v1/topics/${t.id}/search`);
    expect(res.status).toBe(202);
    const { runId } = (await res.json()) as { runId: string };

    const job = dispatcher.jobs.at(-1);
    expect(job).toMatchObject({ type: 'topic', runId, topicId: t.id });
    const queued = (await (await h.call('GET', `/v1/runs/${runId}`)).json()) as { status: string };
    expect(queued.status).toBe('running');

    if (!job) throw new Error('no job queued');
    await h.container.worker.handle(job);
    const run = await waitForRun(h, runId);
    expect(run['status']).toBe('success');
    expect(run['discoveredCount']).toBe(1);
  });

  it('the /events route is not exposed outside worker mode', async () => {
    const res = await fetch(`${h.base}/events`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'daily' }) });
    expect(res.status).toBe(404);
  });
});

describe('a run whose dispatch fails', () => {
  let h: TestHarness;

  beforeAll(async () => {
    h = await startHarness({ dispatcher: new FailingDispatcher() });
  });
  afterAll(async () => {
    await h.stop();
  });

  it('is marked failed instead of staying "running" forever', async () => {
    const t = (await (await h.call('POST', '/v1/topics', { name: 'Fails' })).json()) as { id: string };
    const res = await h.call('POST', `/v1/topics/${t.id}/search`);
    expect(res.status).toBe(202);
    const { runId } = (await res.json()) as { runId: string };
    const run = (await (await h.call('GET', `/v1/runs/${runId}`)).json()) as { status: string; error: string | null };
    expect(run.status).toBe('failed');
    expect(run.error).toBe('invoke denied');
  });
});
