/**
 * The digest HTML copy is optional: saving it creates missing folders, and a folder that can't be
 * written must not fail a search run (it did in the ECS container, where /app/reports didn't exist).
 */
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { saveDigestReport } from '../digest/report-writer.mjs';
import { startHarness, foundVideo, waitForRun, type TestHarness } from './helpers.mjs';

let scratch: string;
beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), 'ytd-reports-'));
});
afterAll(async () => rm(scratch, { recursive: true, force: true }));

describe('saveDigestReport', () => {
  it('creates the dated folder and returns the file path', async () => {
    const path = await saveDigestReport(join(scratch, 'reports'), 'topic.html', '<p>hi</p>', new Date('2026-12-21T12:00:00Z'));
    expect(path).toBe(join(scratch, 'reports', '2026-12-21', 'topic.html'));
    expect(await Bun.file(path ?? '').text()).toBe('<p>hi</p>');
  });

  it('returns null instead of throwing when the folder cannot be created', async () => {
    const blocker = join(scratch, 'not-a-dir');
    await writeFile(blocker, 'file in the way');
    expect(await saveDigestReport(blocker, 'topic.html', '<p>hi</p>')).toBeNull();
  });
});

describe('search run with an unwritable reports folder', () => {
  let h: TestHarness;
  beforeAll(async () => {
    const blocker = join(scratch, 'reports-blocker');
    await writeFile(blocker, 'file in the way');
    h = await startHarness({ reportsDir: blocker });
  }, 120000);
  afterAll(async () => h.stop());

  it('still finishes the run successfully', async () => {
    h.search.videos = [foundVideo('r1', 2, 'Aluminum extrusion CNC router build')];
    const topic = (await (await h.call('POST', '/v1/topics', { name: 'Report folder check', maxAgeDays: 30 })).json()) as { id: string };
    await h.call('POST', `/v1/topics/${topic.id}/queries`, { queryText: 'aluminum extrusion' });
    const { runId } = (await (await h.call('POST', `/v1/topics/${topic.id}/search`)).json()) as { runId: string };
    const run = await waitForRun(h, runId);
    expect(run).toMatchObject({ status: 'success', discoveredCount: 1 });
  });
});
