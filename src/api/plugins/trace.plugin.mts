import { Elysia } from 'elysia';
import { ulid } from 'ulid';
import { enterTrace } from '../../config/trace.mjs';
import { logger } from '../../config/logger.mjs';

/**
 * Mounted on the root app: gives every request a trace id (x-trace-id header or a new ULID)
 * that all logs in that request, including background runs it starts, carry.
 */
export const tracePlugin = new Elysia({ name: 'trace-plugin' })
  .onRequest(({ request, set }) => {
    const traceId = request.headers.get('x-trace-id') ?? ulid();
    enterTrace(traceId);
    set.headers['x-trace-id'] = traceId;
    logger.info('Request', { method: request.method, path: new URL(request.url).pathname });
  })
  .onAfterResponse({ as: 'global' }, ({ request, set }) => {
    logger.info('Response', { method: request.method, path: new URL(request.url).pathname, status: set.status ?? 200 });
  });
