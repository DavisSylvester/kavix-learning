import { Elysia, t } from 'elysia';
import type { TopicsService } from '../../services/topics.service.mjs';
import type { ITokenVerifier } from '../../interfaces/index.mjs';
import { authPlugin } from '../auth.plugin.mjs';

const MaxAge = t.Union([t.Integer({ minimum: 1, maximum: 3650 }), t.Null()]);

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Elysia infers the route and macro types from the chain; they feed OpenAPI and handler typing and are not practical to spell out.
export function topicsRoutes(svc: TopicsService, verifier: ITokenVerifier) {
  return new Elysia({ detail: { tags: ['Topics'] } })
    .use(authPlugin(verifier))
    .get('/topics', ({ user }) => svc.list(user.sub), { auth: true, detail: { summary: "The caller's topics with queries, video counts and last run" } })
    .get('/topics/:id', async ({ params, user, status }) => (await svc.get(user.sub, params.id)) ?? status(404, { error: 'Topic not found' }), {
      auth: true,
      detail: { summary: 'One topic' },
    })
    .post('/topics', async ({ body, user, status }) => status(201, await svc.create(user.sub, body.name, body.maxAgeDays ?? null)), {
      auth: true,
      body: t.Object({ name: t.String({ minLength: 1, maxLength: 200 }), maxAgeDays: t.Optional(MaxAge) }),
      detail: { summary: 'Create a topic. maxAgeDays limits searches to videos published within that many days.' },
    })
    .patch(
      '/topics/:id',
      async ({ params, body, user, status }) => {
        if (body.name === undefined && body.isActive === undefined && body.maxAgeDays === undefined) {
          return status(400, { error: 'Provide at least one of name, isActive, maxAgeDays' });
        }
        return (await svc.update(user.sub, params.id, body)) ?? status(404, { error: 'Topic not found' });
      },
      {
        auth: true,
        body: t.Object({ name: t.Optional(t.String({ minLength: 1, maxLength: 200 })), isActive: t.Optional(t.Boolean()), maxAgeDays: t.Optional(MaxAge) }),
        detail: { summary: 'Rename, enable/disable, or change the max video age of a topic' },
      },
    )
    .delete('/topics/:id', async ({ params, user, status }) => ((await svc.delete(user.sub, params.id)) ? { success: true, deletedId: params.id } : status(404, { error: 'Topic not found' })), {
      auth: true,
      detail: { summary: 'Delete a topic with its runs, ratings and learned preferences' },
    })
    .post('/topics/:id/search', async ({ params, user, status }) => {
      const started = await svc.startSearch(user.sub, params.id);
      return started ? status(202, { started: true, topicId: params.id, runId: started.runId }) : status(404, { error: 'Topic not found' });
    }, { auth: true, detail: { summary: 'Start a search run for a topic (runs in the background; poll GET /v1/runs/:runId)' } })
    .post('/topics/:id/queries', async ({ params, body, user, status }) => {
      const q = await svc.addQuery(user.sub, params.id, body.queryText, body.priority ?? 1);
      return q ? status(201, q) : status(404, { error: 'Topic not found' });
    }, {
      auth: true,
      body: t.Object({ queryText: t.String({ minLength: 1, maxLength: 300 }), priority: t.Optional(t.Integer({ minimum: 1, maximum: 10 })) }),
      detail: { summary: 'Add a search query to a topic' },
    })
    .put('/queries/:id', async ({ params, body, user, status }) => (await svc.updateQuery(user.sub, params.id, body.queryText, body.priority)) ?? status(404, { error: 'Query not found' }), {
      auth: true,
      body: t.Object({ queryText: t.String({ minLength: 1, maxLength: 300 }), priority: t.Integer({ minimum: 1, maximum: 10 }) }),
      detail: { summary: 'Update a query' },
    })
    .patch('/queries/:id/toggle', async ({ params, body, user, status }) => (await svc.setQueryActive(user.sub, params.id, body.isActive)) ?? status(404, { error: 'Query not found' }), {
      auth: true,
      body: t.Object({ isActive: t.Boolean() }),
      detail: { summary: 'Enable or disable a query' },
    })
    .delete('/queries/:id', async ({ params, user, status }) => ((await svc.deleteQuery(user.sub, params.id)) ? { success: true } : status(404, { error: 'Query not found' })), {
      auth: true,
      detail: { summary: 'Delete a query' },
    });
}
