import { Elysia, t } from 'elysia';
import type { RunsService } from '../../services/runs.service.mjs';
import type { StatsService } from '../../services/stats.service.mjs';
import type { ITokenVerifier } from '../../interfaces/index.mjs';
import { authPlugin } from '../auth.plugin.mjs';

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Elysia infers the route and macro types from the chain; they feed OpenAPI and handler typing and are not practical to spell out.
export function runsRoutes(svc: RunsService, stats: StatsService, verifier: ITokenVerifier) {
  return new Elysia({ detail: { tags: ['Runs'] } })
    .use(authPlugin(verifier))
    .get('/runs', ({ query, user }) => svc.list(user.sub, query.page ?? 1, query.pageSize ?? 20, query.topicId ?? null, query.status ?? null), {
      auth: true,
      query: t.Object({
        page: t.Optional(t.Integer({ minimum: 1 })),
        pageSize: t.Optional(t.Integer({ minimum: 1, maximum: 100 })),
        topicId: t.Optional(t.String()),
        status: t.Optional(t.Union([t.Literal('running'), t.Literal('success'), t.Literal('failed')])),
      }),
      detail: { summary: 'The caller\'s runs, newest first. Each run says which ranker scored it (local or claude).' },
    })
    .get('/runs/:id', async ({ params, user, status }) => (await svc.get(user.sub, params.id)) ?? status(404, { error: 'Run not found' }), { auth: true, detail: { summary: 'One run' } })
    .get('/runs/:id/videos', async ({ params, user, status }) => (await svc.videosFor(user.sub, params.id)) ?? status(404, { error: 'Run not found' }), {
      auth: true,
      detail: { summary: "A run's videos with scores, best first" },
    })
    .get('/stats', ({ user }) => stats.get(user.sub), { auth: true, detail: { summary: "The caller's dashboard statistics" } });
}
