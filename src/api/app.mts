import { Elysia, t } from 'elysia';
import { cors } from '@elysiajs/cors';
import { openapi } from '@elysiajs/openapi';
import type { Container } from '../container.mjs';
import { tracePlugin } from './plugins/trace.plugin.mjs';
import { originVerifyPlugin } from './plugins/origin-verify.plugin.mjs';
import { workerRoutes } from './routes/worker.routes.mjs';
import { topicsRoutes } from './routes/topics.routes.mjs';
import { videosRoutes } from './routes/videos.routes.mjs';
import { feedbackRoutes } from './routes/feedback.routes.mjs';
import { tuningRoutes } from './routes/tuning.routes.mjs';
import { devicesRoutes } from './routes/devices.routes.mjs';
import { runsRoutes } from './routes/runs.routes.mjs';
import { queueRoutes } from './routes/queue.routes.mjs';
import { blocksRoutes } from './routes/blocks.routes.mjs';
import { digestRoutes } from './routes/digest.routes.mjs';
import { youtubeRoutes } from './routes/youtube.routes.mjs';
import { oauthRoutes } from './routes/oauth.routes.mjs';
import { accessCheckRoutes, adminRoutes } from './routes/admin.routes.mjs';
import { logger } from '../config/logger.mjs';
import { NotConnectedError, RepositoryError } from '../errors/index.mjs';

/** Builds the HTTP app from an already-built container. Every /v1 route requires an Auth0 token. */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- the app type is inferred from the Elysia chain (exported as App for typed clients); spelling it out is not practical.
export function createApp(c: Container) {
  const v1 = new Elysia({ prefix: '/v1' })
    .use(topicsRoutes(c.topics, c.verifier))
    .use(videosRoutes(c.videos, c.ratings, c.feedback, c.verifier))
    .use(feedbackRoutes(c.feedback, c.verifier))
    .use(tuningRoutes(c.tuningPanel, c.suggestions, c.verifier))
    .use(devicesRoutes(c.push, c.verifier))
    .use(runsRoutes(c.runs, c.stats, c.verifier))
    .use(queueRoutes(c.queue, c.verifier))
    .use(blocksRoutes(c.blocks, c.verifier))
    .use(digestRoutes(c.digest, c.verifier))
    .use(youtubeRoutes(c.account, c.subscriptionRunner, c.verifier))
    .use(adminRoutes(c.invites, c.access, c.verifier));

  return new Elysia()
    .use(originVerifyPlugin(c.env.ORIGIN_VERIFY_VALUE))
    .use(cors({ origin: c.env.CORS_ORIGINS.split(',').map((o) => o.trim()), allowedHeaders: ['authorization', 'content-type', 'x-trace-id'] }))
    .use(openapi({
      path: '/swagger',
      documentation: {
        info: { title: 'Kavix Learning API', version: '2.0.0' },
        components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
        security: [{ bearer: [] }],
      },
    }))
    .use(tracePlugin)
    .onError(({ error, code, status }) => {
      if (code === 'VALIDATION') return status(400, { error: 'Bad Request', message: error.message });
      if (error instanceof NotConnectedError) return status(409, { error: 'YouTube is not connected' });
      if (error instanceof RepositoryError) return status(503, { error: 'Database unavailable' });
      if (code === 'NOT_FOUND') return status(404, { error: 'Not Found' });
      logger.error('Unhandled error', { err: error instanceof Error ? error.message : String(error) });
      return status(500, { error: 'Internal Server Error' });
    })
    .get('/', ({ redirect }) => redirect('/swagger'))
    .get('/health', () => ({ status: 'ok' }), { detail: { tags: ['Health'], summary: 'Liveness' } })
    .get('/ready', async ({ status }) => ((await c.mongo.ping()) ? { status: 'ready', db: 'ok' } : status(503, { status: 'not-ready', db: 'failed' })), {
      detail: { tags: ['Health'], summary: 'Readiness (MongoDB reachable)' },
    })
    .get('/rate', async ({ query, set, status }) => {
      const rating = Number(query.r);
      set.headers['content-type'] = 'text/html; charset=utf-8';
      if (!Number.isInteger(rating) || rating < 1 || rating > 5 || !c.links.verify(query.v, query.t, rating, query.s)) {
        return status(400, '<p>This rating link is not valid.</p>');
      }
      // Digest emails go only to the admin, so their one-click ratings are the admin's.
      const ownerSub = c.access.ownerSub;
      const saved = await c.ratings.submit(query.v, rating, query.t || null, null, ownerSub || null);
      if (!saved) return status(404, '<p>That video is no longer in your digest.</p>');
      const verdict = rating >= 4 ? 'up' : rating <= 2 ? 'down' : null;
      if (verdict && ownerSub) {
        await c.feedback.submit({ sub: ownerSub, email: null }, { videoId: query.v, verdict, topicId: query.t || null, surface: 'email' });
      }
      return `<p>Thanks, ${verdict === 'up' ? 'more like this' : verdict === 'down' ? 'less like this' : 'noted'}.</p><p><a href="${c.env.WEB_BASE_URL}">Open Kavix Learning</a></p>`;
    }, {
      query: t.Object({ v: t.String(), t: t.String(), r: t.String(), s: t.String() }),
      detail: { tags: ['Ratings'], summary: 'One-click rating from a digest email (HMAC-signed link, no sign-in)' },
    })
    .use(oauthRoutes(c.account))
    .use(accessCheckRoutes(c.access, c.env.ACCESS_CHECK_SECRET))
    .use(workerRoutes(c.worker, c.env.WORKER_MODE))
    .use(v1);
}

export type App = ReturnType<typeof createApp>;
