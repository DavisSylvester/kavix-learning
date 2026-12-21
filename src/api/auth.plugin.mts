import { Elysia } from 'elysia';
import type { ITokenVerifier } from '../interfaces/index.mjs';

/**
 * `{ auth: true }` on a route requires a valid Auth0 bearer token and puts the caller in `user`.
 * Without a valid token the route answers 401 before the handler runs.
 */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Elysia infers the route and macro types from the chain; they feed OpenAPI and handler typing and are not practical to spell out.
export function authPlugin(verifier: ITokenVerifier) {
  return new Elysia({ name: 'auth-plugin' }).macro({
    auth: {
      async resolve({ headers, status }) {
        const header = headers['authorization'] ?? '';
        const match = /^Bearer\s+(.+)$/i.exec(header);
        const user = match?.[1] ? await verifier.verify(match[1]) : null;
        if (!user) return status(401, { error: 'Unauthorized' });
        return { user };
      },
    },
  });
}
