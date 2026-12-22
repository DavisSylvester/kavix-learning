import { test, expect } from '@playwright/test';
import { loadCredentials, signIn } from './helpers';

test('signed-in user can open every page without API errors', async ({ page }) => {
  const failures: string[] = [];
  page.on('response', (res) => {
    const url = res.url();
    if (/\/(v1|ready)\b/.test(url) && res.status() >= 500) failures.push(`${res.status()} ${url}`);
    if (/\/v1\//.test(url) && res.status() === 401) failures.push(`401 ${url}`);
  });

  await signIn(page, loadCredentials());
  await expect(page.getByTestId('server-status')).toContainText('Server ready');
  await expect(page.getByTestId('stats-bar')).toBeVisible();

  for (const path of ['/topics', '/videos', '/digest', '/runs', '/subscriptions', '/manage']) {
    await page.goto(path);
    await expect(page.getByTestId('user-menu')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('main .alert-danger'), `${path} shows an error`).toHaveCount(0);
  }
  expect(failures).toEqual([]);

  await page.getByTestId('sign-out').click();
  await expect(page.getByTestId('sign-in')).toBeVisible();
});
