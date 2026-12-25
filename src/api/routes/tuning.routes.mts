import { Elysia, t } from 'elysia';
import type { TuningPanelService } from '../../services/tuning-panel.service.mjs';
import type { SuggestionsService } from '../../tuning/suggestions.service.mjs';
import type { ITokenVerifier } from '../../interfaces/index.mjs';
import { authPlugin } from '../auth.plugin.mjs';

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Elysia infers the route and macro types from the chain; they feed OpenAPI and handler typing and are not practical to spell out.
export function tuningRoutes(svc: TuningPanelService, suggestions: SuggestionsService, verifier: ITokenVerifier) {
  return new Elysia({ detail: { tags: ['Tuning'] } })
    .use(authPlugin(verifier))
    .get('/topics/:id/tuning', async ({ params, user, status }) => (await svc.panel(user.sub, params.id)) ?? status(404, { error: 'Topic not found' }), {
      auth: true,
      params: t.Object({ id: t.String() }),
      detail: { summary: "The topic's AI panel for the caller: taste profile (and, in later phases, Better picks and suggestions)" },
    })
    .post('/topics/:id/tuning/run', async ({ params, user, status }) => (await svc.tuneNow(user.sub, params.id)) ?? status(404, { error: 'Topic not found' }), {
      auth: true,
      params: t.Object({ id: t.String() }),
      detail: { summary: "Tune the topic from the caller's feedback now (no wait); returns the updated panel" },
    })
    .post('/topics/:id/tuning/reviewed', async ({ params, user, status }) => (await svc.markReviewed(user.sub, params.id)) ?? status(404, { error: 'Topic not found' }), {
      auth: true,
      params: t.Object({ id: t.String() }),
      detail: { summary: 'The caller reviewed the topic\'s tuning: resets the "Tune this topic?" counter' },
    })
    .post('/suggestions/:id/:decision', async ({ params, user, status }) => {
      const out = await suggestions.decide(user.sub, params.id, params.decision === 'accept');
      switch (out.status) {
        case 'ok': return { suggestion: out.suggestion, topic: out.topic };
        case 'forbidden': return status(403, { error: 'Only the topic owner can change its queries' });
        case 'not_found': return status(404, { error: 'Suggestion not found' });
        case 'already_decided': return status(409, { error: 'Already decided' });
        case 'query_gone': return status(409, { error: 'The query it changes no longer exists' });
      }
    }, {
      auth: true,
      params: t.Object({ id: t.String(), decision: t.Union([t.Literal('accept'), t.Literal('reject')]) }),
      detail: { summary: "Accept (apply to the topic's queries) or reject a suggestion. Owner only." },
    })
    .post('/topics/:id/better-picks/:videoId/dismiss', async ({ params, user, status }) =>
      ((await svc.dismissPick(user.sub, params.id, params.videoId)) ? { success: true } : status(404, { error: 'Not in your Better picks' })), {
      auth: true,
      params: t.Object({ id: t.String(), videoId: t.String() }),
      detail: { summary: 'Remove a video from the caller\'s Better picks for the topic' },
    });
}
