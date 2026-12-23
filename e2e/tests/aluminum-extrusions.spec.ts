import { test, expect, type APIRequestContext } from '@playwright/test';
import { accessToken, loadCredentials, signIn } from './helpers';

const QUERY_TEXT = 'Aluminum extrusions projects';
const MAX_AGE_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

interface ApiTopic {
  id: string;
  name: string;
}

async function findTopicId(
  api: APIRequestContext,
  token: string,
  name: string,
): Promise<string | null> {
  const res = await api.get('/v1/topics', { headers: { Authorization: `Bearer ${token}` } });
  const body = (await res.json()) as { data: ApiTopic[] };
  return body.data.find((t) => t.name === name)?.id ?? null;
}

test('aluminum extrusions topic only returns videos from the last 365 days', async ({
  page,
  request,
}) => {
  const creds = loadCredentials();
  const topicName = `${QUERY_TEXT} ${Date.now()}`;
  let token: string | null = null;

  page.on('dialog', (dialog) => void dialog.accept());

  try {
    await signIn(page, creds);

    // ---- create the topic with "published within 365 days" -------------------
    await page.goto('/topics');
    await page.getByTestId('new-topic').click();
    await page.getByTestId('topic-name').fill(topicName);
    await page.getByTestId('topic-max-age').selectOption(String(MAX_AGE_DAYS));
    await page.getByTestId('save-topic').click();

    const block = page.locator(`[data-testid="topic-${topicName}"]`);
    await expect(block).toBeVisible();
    await expect(block.getByTestId('max-age-badge')).toContainText(`${MAX_AGE_DAYS}d`);

    // ---- add the query and search ---------------------------------------------
    await block.getByTestId('query-input').fill(QUERY_TEXT);
    await block.getByTestId('save-query').click();
    await expect(block.getByTestId('query-text')).toHaveText(QUERY_TEXT);

    await block.getByTestId('search-now').click();
    await expect(block.getByTestId('run-status')).toBeVisible();

    await expect
      .poll(async () => block.getByTestId('run-status').getAttribute('data-status'), {
        timeout: 4 * 60 * 1000,
        intervals: [3000],
        message: 'search run should finish',
      })
      .not.toBe('running');
    await expect(block.getByTestId('run-status')).toHaveAttribute('data-status', 'success');

    // ---- open the topic's videos ----------------------------------------------
    await block.getByTestId('run-videos-link').click();
    await expect(page).toHaveURL(/\/videos\?topicId=/);
    const rows = page.getByTestId('video-row');
    await expect(rows.first()).toBeVisible();

    const published = await page
      .getByTestId('published')
      .evaluateAll((cells) => cells.map((c) => c.getAttribute('data-published') ?? ''));
    expect(published.length).toBeGreaterThan(0);

    const now = Date.now();
    const cutoff = now - MAX_AGE_DAYS * DAY_MS;
    for (const iso of published) {
      const t = Date.parse(iso);
      expect(Number.isNaN(t), `unparseable date "${iso}"`).toBe(false);
      expect(t, `published ${iso} is older than ${MAX_AGE_DAYS} days`).toBeGreaterThanOrEqual(cutoff);
      expect(t, `published ${iso} is in the future`).toBeLessThanOrEqual(now + DAY_MS);
    }

    // ---- cross-check through the API with the page's token --------------------
    token = await accessToken(page);
    const topicId = await findTopicId(request, token, topicName);
    expect(topicId).not.toBeNull();
    const res = await request.get(
      `/v1/videos?topicId=${topicId}&pageSize=200&englishOnly=false`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { videos: { publishedAt: string }[]; total: number };
    expect(body.total).toBeGreaterThan(0);
    for (const v of body.videos) {
      expect(Date.parse(v.publishedAt), `API video ${v.publishedAt} too old`).toBeGreaterThanOrEqual(cutoff);
    }

    // ---- search again right away: still the whole 365-day window -----------------
    // Regression (2026-12-23): a repeat search used to look only since the previous run and found 0.
    const again = await request.post(`/v1/topics/${topicId}/search`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(again.status()).toBe(202);
    const { runId } = (await again.json()) as { runId: string };
    let run: { status: string; discoveredCount: number; publishedAfter: string | null } = {
      status: 'running',
      discoveredCount: 0,
      publishedAfter: null,
    };
    await expect
      .poll(
        async () => {
          const r = await request.get(`/v1/runs/${runId}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          run = (await r.json()) as typeof run;
          return run.status;
        },
        { timeout: 4 * 60 * 1000, intervals: [3000], message: 'repeat search should finish' },
      )
      .not.toBe('running');
    expect(run.status).toBe('success');
    expect(
      Date.parse(run.publishedAfter ?? ''),
      'repeat search must start 365 days back',
    ).toBeLessThanOrEqual(Date.now() - (MAX_AGE_DAYS - 1) * DAY_MS);
    expect(run.discoveredCount, 'repeat search should find videos').toBeGreaterThan(0);
  } finally {
    // ---- cleanup ----------------------------------------------------------------
    if (process.env['E2E_KEEP'] !== '1') {
      try {
        token = token ?? (await accessToken(page));
        const topicId = await findTopicId(request, token, topicName);
        if (topicId) {
          await request.delete(`/v1/topics/${topicId}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
        }
      } catch {
        // best effort: never mask the real test failure
      }
    }
  }
});
