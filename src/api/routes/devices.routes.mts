import { Elysia, t } from 'elysia';
import type { PushService } from '../../push/push.service.mjs';
import type { ITokenVerifier } from '../../interfaces/index.mjs';
import { authPlugin } from '../auth.plugin.mjs';

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Elysia infers the route and macro types from the chain; they feed OpenAPI and handler typing and are not practical to spell out.
export function devicesRoutes(push: PushService, verifier: ITokenVerifier) {
  return new Elysia({ detail: { tags: ['Push'] } })
    .use(authPlugin(verifier))
    .get('/push/status', () => ({ enabled: push.enabled }), { auth: true, detail: { summary: 'Whether the server can send push notifications' } })
    .post('/devices', async ({ body, user, status }) => {
      await push.register(user.sub, body.token, body.platform);
      return status(201, { success: true });
    }, {
      auth: true,
      body: t.Object({ token: t.String({ minLength: 20, maxLength: 4096 }), platform: t.Union([t.Literal('android'), t.Literal('ios'), t.Literal('web')]) }),
      detail: { summary: "Register this device's FCM token for the caller's push notifications" },
    })
    .delete('/devices/:token', async ({ params, user, status }) => ((await push.unregister(user.sub, params.token)) ? { success: true } : status(404, { error: 'Not registered' })), {
      auth: true,
      params: t.Object({ token: t.String() }),
      detail: { summary: 'Stop push notifications to this device (sign-out)' },
    });
}
