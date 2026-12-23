import { Elysia } from 'elysia';
import { Value } from '@sinclair/typebox/value';
import { JobSchema } from '../../types/index.mjs';
import type { JobWorker } from '../../jobs/job-worker.mjs';
import { logger } from '../../config/logger.mjs';

/**
 * The worker Lambda's entry point. The Lambda Web Adapter posts every non-HTTP event (async invokes
 * from the API, EventBridge Scheduler) to `/events`; the response is sent when the job is done.
 * Registered only when `enabled` (WORKER_MODE), so the API function never exposes it.
 */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Elysia plugin type is inferred.
export function workerRoutes(worker: JobWorker, enabled: boolean) {
  const app = new Elysia({ name: 'worker-routes' });
  if (!enabled) return app;
  return app.post('/events', async ({ body, status }) => {
    if (!Value.Check(JobSchema, body)) {
      logger.error('Worker got an unknown event', { body: JSON.stringify(body).slice(0, 500) });
      return status(400, { error: 'Unknown job' });
    }
    await worker.handle(body);
    return { done: true, job: body.type };
  }, { detail: { hide: true } });
}
