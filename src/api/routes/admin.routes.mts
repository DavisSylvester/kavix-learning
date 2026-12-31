import { timingSafeEqual } from 'node:crypto';
import { Elysia, t } from 'elysia';
import type { ITokenVerifier } from '../../interfaces/index.mjs';
import type { AccessService } from '../../services/access.service.mjs';
import { InvitesService } from '../../services/invites.service.mjs';
import { authPlugin } from '../auth.plugin.mjs';

const Method = t.Union([t.Literal('google'), t.Literal('password')]);

/** `/me` for every user, and the admin's invite list (403 for everyone else). */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Elysia infers the route and macro types from the chain; they feed OpenAPI and handler typing and are not practical to spell out.
export function adminRoutes(invites: InvitesService, access: AccessService, verifier: ITokenVerifier) {
  return new Elysia({ detail: { tags: ['Users'] } })
    .use(authPlugin(verifier))
    .get('/me', ({ user }) => ({ sub: user.sub, email: user.email, isAdmin: access.isAdmin(user) }), {
      auth: true,
      detail: { tags: ['Auth'], summary: 'The signed-in caller (from the access token), and whether they manage users' },
    })
    .get('/admin/invites', async ({ user, status }) => {
      if (!access.isAdmin(user)) return status(403, { error: 'Only the admin manages users' });
      return { data: await invites.list(), passwordInvites: invites.passwordInvitesEnabled };
    }, { auth: true, detail: { summary: 'Everyone invited, newest first, and whether email/password invites are available' } })
    .post('/admin/invites', async ({ body, user, status }) => {
      if (!access.isAdmin(user)) return status(403, { error: 'Only the admin manages users' });
      if (!InvitesService.isEmail(body.email)) return status(400, { error: 'Enter a valid email address' });
      const out = await invites.invite(user, body.email, body.name ?? null, body.method);
      switch (out.status) {
        case 'ok': return status(201, { invite: out.invite, setPasswordUrl: out.setPasswordUrl });
        case 'exists': return status(409, { error: 'That email is already invited' });
        case 'auth0_unavailable': return status(503, { error: 'Email and password invites need the Auth0 Management API client (AUTH0_MGMT_CLIENT_ID / AUTH0_MGMT_CLIENT_SECRET)' });
        case 'auth0_failed': return status(502, { error: out.message });
      }
    }, {
      auth: true,
      body: t.Object({ email: t.String({ minLength: 3, maxLength: 254 }), name: t.Optional(t.Union([t.String({ maxLength: 120 }), t.Null()])), method: Method }),
      detail: { summary: 'Invite someone. password = an Auth0 user is created and a set-password link comes back. Inviting a revoked email restores it.' },
    })
    .post('/admin/invites/:email/password-link', async ({ params, user, status }) => {
      if (!access.isAdmin(user)) return status(403, { error: 'Only the admin manages users' });
      const out = await invites.passwordLink(params.email);
      switch (out.status) {
        case 'ok': return { setPasswordUrl: out.setPasswordUrl };
        case 'not_found': return status(404, { error: 'No active invite for that email' });
        case 'not_password': return status(400, { error: 'That person signs in with Google' });
        case 'auth0_unavailable': return status(503, { error: 'The Auth0 Management API client is not configured' });
        case 'auth0_failed': return status(502, { error: out.message });
      }
    }, { auth: true, detail: { summary: 'A fresh set-password link for an email/password invite' } })
    .get('/admin/access-requests', async ({ user, status }) => {
      if (!access.isAdmin(user)) return status(403, { error: 'Only the admin manages users' });
      return { data: await invites.accessRequests() };
    }, { auth: true, detail: { summary: 'People refused at Google sign-in because they are not invited, most recent first' } })
    .delete('/admin/access-requests/:email', async ({ params, user, status }) => {
      if (!access.isAdmin(user)) return status(403, { error: 'Only the admin manages users' });
      return (await invites.dismissRequest(params.email)) ? { success: true } : status(404, { error: 'No open request for that email' });
    }, { auth: true, detail: { summary: 'Dismiss a sign-in request (it shows again if they try again)' } })
    .delete('/admin/invites/:email', async ({ params, user, status }) => {
      if (!access.isAdmin(user)) return status(403, { error: 'Only the admin manages users' });
      const out = await invites.revoke(params.email);
      return out ? { invite: out.invite, auth0Blocked: out.auth0Blocked } : status(404, { error: 'No active invite for that email' });
    }, { auth: true, detail: { summary: 'Revoke access now (their feed is kept; invite them again to restore it)' } });
}

/**
 * Asked by the Auth0 post-login Action for each Google sign-in: is this email invited? Public, but only answers
 * a caller that sends the shared `ACCESS_CHECK_SECRET`. With no secret configured the route does not exist.
 */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Elysia infers the route types from the chain; they are not practical to spell out.
export function accessCheckRoutes(access: AccessService, secret: string) {
  const expected = Buffer.from(secret);
  return new Elysia({ detail: { tags: ['Users'] } })
    .post('/v1/access/check', async ({ body, headers, status }) => {
      if (secret === '') return status(404, { error: 'Not Found' });
      const given = Buffer.from(headers['x-access-check-secret'] ?? '');
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) return status(401, { error: 'Unauthorized' });
      return { allowed: await access.checkSignIn(body.email) };
    }, {
      body: t.Object({ email: t.String({ minLength: 3, maxLength: 254 }) }),
      detail: { summary: 'For the Auth0 Action: is this email invited? A "no" is recorded as a sign-in request for the admin. (shared-secret header)' },
    });
}
