import { randomBytes } from 'node:crypto';
import type { IAuth0Admin } from '../interfaces/index.mjs';
import { Auth0AdminError } from '../errors/index.mjs';
import { logger } from '../config/logger.mjs';

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** A week: how long a set-password link stays valid. */
const TICKET_TTL_SECONDS: number = 7 * 24 * 3600;

/**
 * Auth0 Management API through a confidential M2M client (client credentials). Runs only on the server;
 * the client secret never reaches a browser or phone. Scopes needed: read:users, create:users,
 * update:users, create:user_tickets.
 */
export class Auth0ManagementClient implements IAuth0Admin {

  private token: { value: string; expiresAt: number } | null = null;

  public constructor(
    private readonly domain: string,
    private readonly clientId: string,
    private readonly clientSecret: string,
    private readonly connection: string,
    private readonly fetchFn: Fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  public get enabled(): boolean {
    return this.domain !== '' && this.clientId !== '' && this.clientSecret !== '';
  }

  public async createPasswordUser(email: string, name: string | null): Promise<string> {
    const res = await this.call('POST', '/api/v2/users', {
      connection: this.connection,
      email,
      ...(name ? { name } : {}),
      // Never shown or sent anywhere: the user sets their own password through the ticket link.
      password: `${randomBytes(24).toString('base64url')}!Aa1`,
      email_verified: false,
      verify_email: false,
    });
    if (res.status === 409) {
      const existing = await this.usersByEmail(email);
      const inConnection = existing.find((u) => u.identities.some((i) => i.connection === this.connection));
      if (inConnection) return inConnection.user_id;
      throw new Auth0AdminError('A user with that email already exists in another connection', 409);
    }
    const body = await this.json<{ user_id?: unknown }>(res, 'create user');
    if (typeof body.user_id !== 'string') throw new Auth0AdminError('Auth0 did not return a user id', res.status);
    return body.user_id;
  }

  public async passwordTicket(userId: string, resultUrl: string): Promise<string> {
    const res = await this.call('POST', '/api/v2/tickets/password-change', {
      user_id: userId,
      result_url: resultUrl,
      ttl_sec: TICKET_TTL_SECONDS,
      mark_email_as_verified: true,
    });
    const body = await this.json<{ ticket?: unknown }>(res, 'create password ticket');
    if (typeof body.ticket !== 'string') throw new Auth0AdminError('Auth0 did not return a ticket', res.status);
    return body.ticket;
  }

  public async userIdsByEmail(email: string): Promise<string[]> {
    return (await this.usersByEmail(email)).map((u) => u.user_id);
  }

  public async setBlocked(userId: string, blocked: boolean): Promise<void> {
    const res = await this.call('PATCH', `/api/v2/users/${encodeURIComponent(userId)}`, { blocked });
    await this.json<unknown>(res, blocked ? 'block user' : 'unblock user');
  }

  private async usersByEmail(email: string): Promise<{ user_id: string; identities: { connection: string }[] }[]> {
    const res = await this.call('GET', `/api/v2/users-by-email?email=${encodeURIComponent(email)}`);
    const body = await this.json<unknown>(res, 'find users by email');
    if (!Array.isArray(body)) return [];
    return body
      .filter((u): u is { user_id: string; identities?: { connection?: unknown }[] } => typeof u === 'object' && u !== null && typeof (u as { user_id?: unknown }).user_id === 'string')
      .map((u) => ({
        user_id: u.user_id,
        identities: (u.identities ?? []).map((i) => ({ connection: typeof i.connection === 'string' ? i.connection : '' })),
      }));
  }

  private async call(method: string, path: string, body?: unknown): Promise<Response> {
    if (!this.enabled) throw new Auth0AdminError('The Auth0 Management API client is not configured', 0);
    const token = await this.accessToken();
    try {
      return await this.fetchFn(`https://${this.domain}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch (err: unknown) {
      throw new Auth0AdminError(`Auth0 did not answer: ${err instanceof Error ? err.message : String(err)}`, 0);
    }
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > this.now()) return this.token.value;
    let res: Response;
    try {
      res = await this.fetchFn(`https://${this.domain}/oauth/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ grant_type: 'client_credentials', client_id: this.clientId, client_secret: this.clientSecret, audience: `https://${this.domain}/api/v2/` }),
      });
    } catch (err: unknown) {
      throw new Auth0AdminError(`Auth0 did not answer: ${err instanceof Error ? err.message : String(err)}`, 0);
    }
    const body = await this.json<{ access_token?: unknown; expires_in?: unknown }>(res, 'get a Management API token');
    if (typeof body.access_token !== 'string') throw new Auth0AdminError('Auth0 did not return an access token', res.status);
    const lifetime = typeof body.expires_in === 'number' ? body.expires_in : 3600;
    this.token = { value: body.access_token, expiresAt: this.now() + Math.max(60, lifetime - 60) * 1000 };
    return this.token.value;
  }

  private async json<T>(res: Response, what: string): Promise<T> {
    const text = await res.text();
    if (!res.ok) {
      let message = text.slice(0, 300);
      try {
        const parsed: unknown = JSON.parse(text);
        if (typeof parsed === 'object' && parsed !== null && typeof (parsed as { message?: unknown }).message === 'string') message = (parsed as { message: string }).message;
      } catch {
        // Not JSON: keep the raw text.
      }
      logger.warn('Auth0 Management API call failed', { what, status: res.status, message });
      throw new Auth0AdminError(`Could not ${what}: ${message}`, res.status);
    }
    return (text ? JSON.parse(text) : {}) as T;
  }
}
