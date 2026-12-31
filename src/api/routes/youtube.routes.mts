import { Elysia, t } from 'elysia';
import type { YouTubeAccountService } from '../../services/youtube-account.service.mjs';
import type { SubscriptionRunnerService } from '../../jobs/subscription-runner.service.mjs';
import type { ITokenVerifier } from '../../interfaces/index.mjs';
import { authPlugin } from '../auth.plugin.mjs';

/** Everything that needs the user's connected YouTube account. A missing connection answers 409. */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Elysia infers the route and macro types from the chain; they feed OpenAPI and handler typing and are not practical to spell out.
export function youtubeRoutes(account: YouTubeAccountService, runner: SubscriptionRunnerService, verifier: ITokenVerifier) {
  return new Elysia({ detail: { tags: ['Subscriptions'] } })
    .use(authPlugin(verifier))
    .get('/subscriptions/status', ({ user }) => account.status(user.sub), { auth: true, detail: { summary: 'Is YouTube connected, how many channels, and the last subscription run' } })
    .post('/subscriptions/connect', ({ user }) => ({ authUrl: account.connectUrl(user.sub) }), {
      auth: true,
      detail: { summary: 'Start connecting a YouTube account: open the returned URL in a browser' },
    })
    .post('/subscriptions/run', async ({ user, status }) => {
      const started = await runner.start(user.sub);
      return started ? status(202, started) : status(409, { error: 'YouTube is not connected' });
    }, { auth: true, detail: { summary: 'Fetch, rank and send the subscription digest now (runs in the background; poll GET /runs/:id)' } })
    .post('/channels/:channelId/unsubscribe', async ({ params, user, status }) =>
      (await account.unsubscribe(user.sub, params.channelId)) ? { success: true } : status(404, { error: 'Not subscribed to that channel' }), {
      auth: true,
      detail: { summary: 'Unsubscribe from a channel on YouTube' },
    })
    .post('/queue/playlist', async ({ body, user, status }) => {
      const created = await account.createPlaylist(user.sub, body?.title ?? null);
      return created ? status(201, created) : status(400, { error: 'The queue is empty' });
    }, {
      auth: true,
      body: t.Optional(t.Object({ title: t.Optional(t.String({ minLength: 1, maxLength: 150 })) })),
      detail: { summary: "Turn the caller's queue into a private YouTube playlist" },
    });
}
