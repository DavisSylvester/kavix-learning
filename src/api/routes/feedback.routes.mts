import { Elysia, t } from 'elysia';
import type { FeedbackService } from '../../services/feedback.service.mjs';
import type { ITokenVerifier } from '../../interfaces/index.mjs';
import { FeedbackInputSchema } from '../../types/index.mjs';
import { authPlugin } from '../auth.plugin.mjs';

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Elysia infers the route and macro types from the chain; they feed OpenAPI and handler typing and are not practical to spell out.
export function feedbackRoutes(svc: FeedbackService, verifier: ITokenVerifier) {
  return new Elysia({ detail: { tags: ['Feedback'] } })
    .use(authPlugin(verifier))
    .get('/feedback/reasons', () => ({ reasons: svc.reasons() }), {
      auth: true,
      detail: { summary: 'The reason chips: label, thumbs direction, group and how far each applies' },
    })
    .post('/feedback', async ({ body, user, status }) => {
      const saved = await svc.submit(user, body);
      return saved ? status(201, saved) : status(404, { error: 'Video not found' });
    }, {
      auth: true,
      body: FeedbackInputSchema,
      detail: { summary: 'Thumbs up or down on a video, with reason chips. Replaces any earlier verdict by the caller on that video.' },
    })
    .delete('/feedback/:videoId', async ({ params, user, status }) =>
      ((await svc.remove(user, params.videoId)) ? { success: true } : status(404, { error: 'No feedback on that video' })), {
      auth: true,
      params: t.Object({ videoId: t.String({ minLength: 1, maxLength: 64 }) }),
      detail: { summary: "Take back the caller's verdict on a video (also un-hides it)" },
    });
}
