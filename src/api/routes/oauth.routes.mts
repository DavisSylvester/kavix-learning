import { Elysia, t } from 'elysia';
import type { YouTubeAccountService } from '../../services/youtube-account.service.mjs';

const page = (message: string): string =>
  `<!doctype html><html><body style="font-family:Arial,sans-serif;max-width:480px;margin:80px auto;text-align:center;"><h2>${message}</h2><p>You can close this tab.</p></body></html>`;

/** Public: Google redirects the browser here after consent. Guarded by the signed `state`. */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Elysia infers the route types from the chain; they are not practical to spell out.
export function oauthRoutes(account: YouTubeAccountService) {
  return new Elysia({ detail: { tags: ['Subscriptions'] } })
    .get('/oauth/google/callback', async ({ query, set, status }) => {
      set.headers['content-type'] = 'text/html; charset=utf-8';
      if (query.error || !query.code || !query.state) return status(400, page('Google did not authorize the connection.'));
      const result = await account.handleCallback(query.code, query.state);
      if (result === 'connected') return page('YouTube connected');
      if (result === 'invalid-state') return status(400, page('This connection link expired. Start again from the app.'));
      if (result === 'no-refresh-token') return status(400, page('Google did not return an offline token. Start again and approve every prompt.'));
      return status(502, page('Could not finish connecting to Google.'));
    }, {
      query: t.Object({ code: t.Optional(t.String()), state: t.Optional(t.String()), error: t.Optional(t.String()), scope: t.Optional(t.String()) }),
      detail: { summary: 'Google OAuth redirect target (public)' },
    });
}
