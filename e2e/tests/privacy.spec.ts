import { test, expect } from '@playwright/test';

// The privacy policy must load without signing in: Google's OAuth consent screen and Google Play link to it.
test('privacy policy is public', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByTestId('privacy-policy')).toContainText('Privacy Policy');
  await expect(page.getByTestId('privacy-policy')).toContainText('Limited Use');
});
