import type { IAuth0Admin, IAuthUser } from '../interfaces/index.mjs';
import type { AccessRequest, Invite, InviteMethod } from '../types/index.mjs';
import type { InvitesRepository } from '../repository/invites.repository.mjs';
import type { AccessRequestsRepository } from '../repository/access-requests.repository.mjs';
import type { AccessService } from './access.service.mjs';
import { Auth0AdminError } from '../errors/index.mjs';
import { logger } from '../config/logger.mjs';

export type InviteOutcome =
  | { status: 'ok'; invite: Invite; setPasswordUrl: string | null }
  | { status: 'exists' | 'auth0_unavailable' }
  | { status: 'auth0_failed'; message: string };

export type PasswordLinkOutcome =
  | { status: 'ok'; setPasswordUrl: string }
  | { status: 'not_found' | 'not_password' | 'auth0_unavailable' }
  | { status: 'auth0_failed'; message: string };

const EMAIL: RegExp = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The admin's invite list: who may sign in, and how. Each invited person gets their own, empty feed. */
export class InvitesService {

  public constructor(
    private readonly invites: InvitesRepository,
    private readonly auth0: IAuth0Admin,
    private readonly access: AccessService,
    private readonly requests: AccessRequestsRepository,
    /** Where the set-password page sends the user afterwards (the web app's sign-in page). */
    private readonly signInUrl: string,
  ) {}

  public static isEmail(value: string): boolean {
    return EMAIL.test(value.trim());
  }

  public get passwordInvitesEnabled(): boolean {
    return this.auth0.enabled;
  }

  public async list(): Promise<Invite[]> {
    return this.invites.list();
  }

  /** People who tried to sign in with Google but are not invited, most recent first. */
  public async accessRequests(): Promise<AccessRequest[]> {
    return this.requests.listOpen();
  }

  /** Hides a request until that person tries again. False when there is no open request. */
  public async dismissRequest(email: string): Promise<boolean> {
    return this.requests.dismiss(email.trim().toLowerCase());
  }

  /**
   * Invites someone. Google: the Auth0 Action admits their email from now on. Password: an Auth0 database user is
   * created and a one-time set-password link comes back for the admin to send them. Inviting a revoked person again
   * restores their access (and their feed, which was kept).
   */
  public async invite(admin: IAuthUser, emailInput: string, nameInput: string | null, method: InviteMethod): Promise<InviteOutcome> {
    const email = emailInput.trim().toLowerCase();
    const name = nameInput?.trim() || null;
    const existing = await this.invites.find(email);
    if (existing?.status === 'active') return { status: 'exists' };
    if (method === 'password' && !this.auth0.enabled) return { status: 'auth0_unavailable' };
    try {
      let auth0UserId: string | null = existing?.auth0UserId ?? null;
      let setPasswordUrl: string | null = null;
      if (method === 'password') {
        auth0UserId = await this.auth0.createPasswordUser(email, name);
        setPasswordUrl = await this.auth0.passwordTicket(auth0UserId, this.signInUrl);
      }
      if (existing?.status === 'revoked') await this.unblock(email);
      const invite = await this.invites.upsertActive({ email, name, method, invitedBy: admin.sub, auth0UserId });
      await this.requests.remove(email);
      this.access.forget(email);
      logger.info('User invited', { method, restored: existing?.status === 'revoked' });
      return { status: 'ok', invite, setPasswordUrl };
    } catch (err: unknown) {
      if (err instanceof Auth0AdminError) return { status: 'auth0_failed', message: err.message };
      throw err;
    }
  }

  /** A fresh set-password link for a password invite (the first one expired or was lost). */
  public async passwordLink(emailInput: string): Promise<PasswordLinkOutcome> {
    const invite = await this.invites.find(emailInput.trim().toLowerCase());
    if (!invite || invite.status !== 'active') return { status: 'not_found' };
    if (invite.method !== 'password') return { status: 'not_password' };
    if (!this.auth0.enabled) return { status: 'auth0_unavailable' };
    try {
      const userId = invite.auth0UserId ?? (await this.auth0.createPasswordUser(invite.email, invite.name));
      return { status: 'ok', setPasswordUrl: await this.auth0.passwordTicket(userId, this.signInUrl) };
    } catch (err: unknown) {
      if (err instanceof Auth0AdminError) return { status: 'auth0_failed', message: err.message };
      throw err;
    }
  }

  /**
   * Revokes access: the API refuses them at once, and their Auth0 users are blocked so they cannot sign in again.
   * Their feed is kept, so inviting them again brings it back. Null when there is no active invite.
   */
  public async revoke(emailInput: string): Promise<{ invite: Invite; auth0Blocked: boolean } | null> {
    const email = emailInput.trim().toLowerCase();
    const doc = await this.invites.revoke(email);
    if (!doc) return null;
    this.access.forget(email);
    let auth0Blocked = false;
    if (this.auth0.enabled) {
      try {
        const ids = new Set([...(doc.auth0UserId ? [doc.auth0UserId] : []), ...(await this.auth0.userIdsByEmail(email))]);
        for (const id of ids) await this.auth0.setBlocked(id, true);
        auth0Blocked = ids.size > 0;
      } catch (err: unknown) {
        // The API still refuses them; only the Auth0 block is missing.
        logger.warn('Could not block revoked user in Auth0', { err: err instanceof Error ? err.message : String(err) });
      }
    }
    logger.info('Invite revoked', { auth0Blocked });
    return { invite: this.invites.toDomain(doc), auth0Blocked };
  }

  private async unblock(email: string): Promise<void> {
    if (!this.auth0.enabled) return;
    for (const id of await this.auth0.userIdsByEmail(email)) await this.auth0.setBlocked(id, false);
  }
}
