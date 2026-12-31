import { Elysia, t } from 'elysia';
import type { BlocksService } from '../../services/blocks.service.mjs';
import type { ITokenVerifier } from '../../interfaces/index.mjs';
import { authPlugin } from '../auth.plugin.mjs';

const BlockType = t.Union([t.Literal('video'), t.Literal('channel')]);

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Elysia infers the route and macro types from the chain; they feed OpenAPI and handler typing and are not practical to spell out.
export function blocksRoutes(svc: BlocksService, verifier: ITokenVerifier) {
  return new Elysia({ detail: { tags: ['Curation'] } })
    .use(authPlugin(verifier))
    .get('/blocks', ({ user }) => svc.list(user.sub), { auth: true, detail: { summary: "The caller's blocked videos and channels" } })
    .post('/blocks', async ({ body, user, status }) => {
      await svc.add(user.sub, body.type, body.id, body.title ?? null);
      return status(201, { success: true });
    }, {
      auth: true,
      body: t.Object({ type: BlockType, id: t.String({ minLength: 1, maxLength: 64 }), title: t.Optional(t.Union([t.String({ maxLength: 300 }), t.Null()])) }),
      detail: { summary: 'Block a video or a whole channel (idempotent)' },
    })
    .delete('/blocks/:type/:id', async ({ params, user, status }) => ((await svc.remove(user.sub, params.type, params.id)) ? { success: true } : status(404, { error: 'Not blocked' })), {
      auth: true,
      params: t.Object({ type: BlockType, id: t.String() }),
      detail: { summary: 'Unblock a video or channel' },
    });
}
