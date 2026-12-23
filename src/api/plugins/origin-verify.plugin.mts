import { timingSafeEqual } from 'node:crypto';
import { Elysia } from 'elysia';

export const ORIGIN_VERIFY_HEADER: string = 'x-origin-verify';

/** True when `actual` equals `expected`, compared in constant time. */
export function originMatches(expected: string, actual: string | null): boolean {
  if (actual === null) return false;
  const a: Buffer = Buffer.from(expected);
  const b: Buffer = Buffer.from(actual);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * In AWS the API Lambda has a public function URL; only CloudFront knows this header value, so
 * requests that skip CloudFront get 403. `/health` stays open for the Lambda Web Adapter's readiness
 * check. Empty `expected` (local dev, tests) turns the check off.
 */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Elysia plugin type is inferred.
export function originVerifyPlugin(expected: string) {
  return new Elysia({ name: 'origin-verify' }).onRequest(({ request, status }) => {
    if (!expected) return undefined;
    if (new URL(request.url).pathname === '/health') return undefined;
    if (originMatches(expected, request.headers.get(ORIGIN_VERIFY_HEADER))) return undefined;
    return status(403, { error: 'Forbidden' });
  });
}
