import { Elysia, t } from 'elysia';
import type { DigestService } from '../../services/digest.service.mjs';
import type { ITokenVerifier } from '../../interfaces/index.mjs';
import { authPlugin } from '../auth.plugin.mjs';

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Elysia infers the route and macro types from the chain; they feed OpenAPI and handler typing and are not practical to spell out.
export function digestRoutes(svc: DigestService, verifier: ITokenVerifier) {
  return new Elysia({ detail: { tags: ['Digest'] } })
    .use(authPlugin(verifier))
    .get('/digest/latest', ({ query, user }) => svc.latest(query.source ?? null, user.sub), {
      auth: true,
      query: t.Object({ source: t.Optional(t.Union([t.Literal('topic'), t.Literal('subscription')])) }),
      detail: { summary: 'The latest digest (videos picked for the email), grouped by category' },
    });
}
