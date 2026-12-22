import { expect, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const AUTH0_AUDIENCE = 'https://api.youtube-digest.local';

export interface Credentials {
  email: string;
  password: string;
}

/** Reads E2E_WEB_EMAIL / E2E_WEB_PASSWORD from the repo-root .env.e2e.local (never printed). */
export function loadCredentials(): Credentials {
  const file = resolve(__dirname, '..', '..', '.env.e2e.local');
  const values = new Map<string, string>();
  if (existsSync(file)) {
    for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq < 1) continue;
      let value = line.slice(eq + 1).trim();
      if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
      values.set(line.slice(0, eq).trim(), value);
    }
  }
  const email = process.env['E2E_WEB_EMAIL'] ?? values.get('E2E_WEB_EMAIL');
  const password = process.env['E2E_WEB_PASSWORD'] ?? values.get('E2E_WEB_PASSWORD');
  if (!email || !password) {
    throw new Error('E2E_WEB_EMAIL / E2E_WEB_PASSWORD missing from .env.e2e.local');
  }
  return { email, password };
}

/** Signs in through Auth0 Universal Login (handles identifier-first and a consent screen). */
export async function signIn(page: Page, creds: Credentials): Promise<void> {
  await page.goto('/');
  await page.getByTestId('sign-in').click();

  await page.waitForURL(/auth-mgmt-it\.us\.auth0\.com/);
  const username = page.locator('input[name="username"], input#username').first();
  await username.fill(creds.email);

  const password = page.locator('input[name="password"], input#password').first();
  if (!(await password.isVisible().catch(() => false))) {
    await page.locator('button[type="submit"]:visible').first().click();
    await password.waitFor({ state: 'visible' });
  }
  await password.fill(creds.password);
  await page.locator('button[type="submit"]:visible').first().click();

  // Back on the app, or on an Auth0 consent screen first.
  const userMenu = page.getByTestId('user-menu');
  const authError = page.getByTestId('auth-error');
  for (let i = 0; i < 40; i++) {
    if (await userMenu.isVisible().catch(() => false)) return;
    if (await authError.isVisible().catch(() => false)) {
      throw new Error(`Sign-in rejected: ${await authError.innerText()}`);
    }
    const accept = page.getByRole('button', { name: /^accept$/i });
    if (await accept.isVisible().catch(() => false)) await accept.click();
    await page.waitForTimeout(500);
  }
  await expect(userMenu).toBeVisible();
}

/** Pulls the Auth0 access token for the API audience out of the SPA's local storage. */
export async function accessToken(page: Page): Promise<string> {
  const token = await page.evaluate((audience: string): string | null => {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('@@auth0spajs@@') || !key.includes(audience)) continue;
      const parsed = JSON.parse(localStorage.getItem(key) ?? '{}') as {
        body?: { access_token?: string };
      };
      if (parsed.body?.access_token) return parsed.body.access_token;
    }
    return null;
  }, AUTH0_AUDIENCE);
  if (!token) throw new Error('No Auth0 access token in local storage');
  return token;
}

