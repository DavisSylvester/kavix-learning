import { Elysia, t } from 'elysia';
import type { QueueService } from '../../services/queue.service.mjs';
import type { ITokenVerifier } from '../../interfaces/index.mjs';
import { authPlugin } from '../auth.plugin.mjs';

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Elysia infers the route and macro types from the chain; they feed OpenAPI and handler typing and are not practical to spell out.
export function queueRoutes(svc: QueueService, verifier: ITokenVerifier) {
  return new Elysia({ detail: { tags: ['Queue'] } })
    .use(authPlugin(verifier))
    .get('/queue', ({ user }) => svc.list(user.sub), { auth: true, detail: { summary: "The caller's watch queue, in play order" } })
    .post('/queue', async ({ body, user, status }) => {
      const item = await svc.add(user.sub, body.videoId);
      return item ? status(201, item) : status(404, { error: 'Video not found' });
    }, { auth: true, body: t.Object({ videoId: t.String({ minLength: 1 }) }), detail: { summary: 'Add a video to the end of the queue (no duplicates)' } })
    .put('/queue/order', ({ body, user }) => svc.reorder(user.sub, body.videoIds), {
      auth: true,
      body: t.Object({ videoIds: t.Array(t.String(), { maxItems: 500 }) }),
      detail: { summary: 'Reorder the queue' },
    })
    .delete('/queue/:videoId', async ({ params, user, status }) => ((await svc.remove(user.sub, params.videoId)) ? { success: true } : status(404, { error: 'Not in queue' })), {
      auth: true,
      detail: { summary: 'Remove one video from the queue' },
    })
    .delete('/queue', async ({ user }) => ({ removed: await svc.clear(user.sub) }), { auth: true, detail: { summary: 'Clear the queue' } })
    .get('/me', ({ user }) => user, { auth: true, detail: { tags: ['Auth'], summary: 'The signed-in caller (from the access token)' } });
}
