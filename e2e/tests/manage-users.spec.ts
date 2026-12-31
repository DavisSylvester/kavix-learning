import { test, expect } from '@playwright/test';
import { loadCredentials, signIn } from './helpers';

/**
 * Manage > Users: the admin invites someone (Google sign-in), revokes them and restores them.
 * Only the admin sees the tab, so the test skips for any other account (the cloud e2e user is not the admin).
 * Invites go to `@example.test` addresses, which can never sign in.
 */
test('the admin invites, revokes and restores a user from Manage', async ({ page }) => {
  await signIn(page, loadCredentials());
  await page.goto('/manage');
  await expect(page.getByTestId('user-menu')).toBeVisible();
  await page.waitForLoadState('networkidle');
  const usersTab = page.getByTestId('tab-users');
  test.skip(!(await usersTab.isVisible()), 'The signed-in e2e account is not the admin');

  await usersTab.click();
  await expect(page).toHaveURL(/tab=users/);
  await expect(page.getByTestId('invite-form')).toBeVisible();

  const email = `e2e-invite-${Date.now()}@example.test`;
  await page.getByTestId('invite-email').fill(email);
  await page.getByTestId('invite-name').fill('E2E Invitee');
  await page.getByTestId('invite-submit').click();
  await expect(page.getByTestId('users-notice')).toContainText(`${email} can now sign in with Google`);

  const row = page.getByTestId(`user-${email}`);
  await expect(row).toContainText('E2E Invitee');
  await expect(row).toContainText('Invited, not signed in yet');
  await page.screenshot({ path: 'test-results/manage-users-invited.png', fullPage: true });

  // Inviting the same address again is refused with the server's reason.
  await page.getByTestId('invite-email').fill(email);
  await page.getByTestId('invite-submit').click();
  await expect(page.getByTestId('users-error')).toContainText('already invited');

  // Revoke asks once more before it acts.
  await row.getByTestId('revoke').click();
  await row.getByTestId('revoke-confirm').click();
  await expect(row).toContainText('Access revoked');
  await expect(page.getByTestId('users-notice')).toContainText(`${email} can no longer use Kavix Learning`);

  await row.getByTestId('restore').click();
  await expect(page.getByTestId(`user-${email}`)).toContainText('Invited, not signed in yet');
  await page.screenshot({ path: 'test-results/manage-users-restored.png', fullPage: true });

  // The tab survives a reload through the query string.
  await page.reload();
  await expect(page.getByTestId('invite-form')).toBeVisible();
});

/**
 * Someone refused at Google sign-in shows under "Tried to sign in", and "Let them in" invites them. The refusal is
 * made the way the Auth0 Action makes it, so this needs E2E_ACCESS_CHECK_SECRET (local runs only).
 */
test('the admin lets in someone who was refused at sign-in', async ({ page, request, baseURL }) => {
  const secret = process.env['E2E_ACCESS_CHECK_SECRET'];
  test.skip(!secret, 'E2E_ACCESS_CHECK_SECRET is not set');
  const email = `e2e-refused-${Date.now()}@example.test`;
  const api = process.env['E2E_API_URL'] ?? baseURL ?? '';
  const res = await request.post(`${api}/v1/access/check`, { headers: { 'x-access-check-secret': secret ?? '' }, data: { email } });
  expect(await res.json()).toEqual({ allowed: false });

  await signIn(page, loadCredentials());
  await page.goto('/manage?tab=users');
  const usersTab = page.getByTestId('tab-users');
  await expect(page.getByTestId('user-menu')).toBeVisible();
  await page.waitForLoadState('networkidle');
  test.skip(!(await usersTab.isVisible()), 'The signed-in e2e account is not the admin');

  const req = page.getByTestId(`request-${email}`);
  await expect(req).toContainText('1 attempt');
  await page.screenshot({ path: 'test-results/manage-users-requests.png', fullPage: true });
  await req.getByTestId('let-in').click();
  await expect(page.getByTestId('users-notice')).toContainText(`${email} can now sign in with Google`);
  await expect(page.getByTestId(`request-${email}`)).toHaveCount(0);
  await expect(page.getByTestId(`user-${email}`)).toContainText('Invited, not signed in yet');
});
