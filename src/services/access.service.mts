import type { IAccessChecker, IAuthUser } from '../interfaces/index.mjs';
import type { InvitesRepository } from '../repository/invites.repository.mjs';
import type { AccessRequestsRepository } from '../repository/access-requests.repository.mjs';
import type { InviteDoc } from '../repository/mongo.mjs';

/** How long one Lambda instance trusts its copy of an invite. A revoke made on the same instance applies at once. */
const CACHE_MS: number = 60 * 1000;
/** How often a user's "last seen" time is written. */
const SEEN_EVERY_MS: number = 60 * 60 * 1000;

/**
 * Who may use the app. Auth0 decides who can sign in (the Action admits invited Google emails; database users
 * exist only when the admin created them). On top of that, the API refuses anyone whose invite was revoked,
 * so a revoke applies at once instead of when their token expires.
 *
 * `ownerSubs` is the OWNER_SUB setting split on commas: the first is the admin, the others are the admin's
 * other sign-ins (another Google account, the phone). They all see the admin's feed.
 */
export class AccessService implements IAccessChecker {

  private readonly cache: Map<string, { invite: InviteDoc | null; at: number }> = new Map();

  public constructor(
    private readonly invites: InvitesRepository,
    private readonly ownerSubs: string[],
    private readonly requests: AccessRequestsRepository,
    private readonly now: () => number = Date.now,
  ) {}

  /** The admin's Auth0 subject ('' = none configured, development). */
  public get ownerSub(): string {
    return this.ownerSubs[0] ?? '';
  }

  /** The admin manages invites. With no admin configured (development) everyone is. */
  public isAdmin(user: IAuthUser): boolean {
    return this.ownerSubs.length === 0 || this.ownerSubs.includes(user.sub);
  }

  public async resolve(user: IAuthUser): Promise<IAuthUser | null> {
    if (this.ownerSubs.includes(user.sub)) return { sub: this.ownerSub, email: user.email };
    const invite = await this.inviteFor(user);
    if (invite?.status === 'revoked') return null;
    if (invite && (invite.auth0UserId !== user.sub || !invite.lastSeenAt || this.now() - invite.lastSeenAt.getTime() > SEEN_EVERY_MS)) {
      const at = new Date(this.now());
      await this.invites.markSeen(invite._id, user.sub, at);
      this.remember(user, { ...invite, auth0UserId: user.sub, lastSeenAt: at });
    }
    return user;
  }

  /** Is this email invited (and not revoked)? The Auth0 Action asks this for Google sign-ins. */
  public async isInvited(email: string): Promise<boolean> {
    const invite = await this.invites.find(email.trim().toLowerCase());
    return invite?.status === 'active';
  }

  /**
   * The Auth0 Action's question for a Google sign-in it is about to refuse. A "no" is recorded, so the admin sees
   * who tried and can let them in from Manage > Users.
   */
  public async checkSignIn(email: string): Promise<boolean> {
    const allowed = await this.isInvited(email);
    if (!allowed) await this.requests.record(email.trim().toLowerCase(), new Date(this.now()));
    return allowed;
  }

  /** Drops cached invites for an email, so a change made on this instance applies at once. */
  public forget(email: string): void {
    const key = email.toLowerCase();
    for (const [k, v] of this.cache) {
      if (v.invite?._id === key || k === `email:${key}`) this.cache.delete(k);
    }
  }

  private async inviteFor(user: IAuthUser): Promise<InviteDoc | null> {
    const key = user.email ? `email:${user.email.toLowerCase()}` : `sub:${user.sub}`;
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < CACHE_MS) return hit.invite;
    const invite = user.email
      ? (await this.invites.find(user.email)) ?? (await this.invites.findByAuth0UserId(user.sub))
      : await this.invites.findByAuth0UserId(user.sub);
    this.cache.set(key, { invite, at: this.now() });
    return invite;
  }

  private remember(user: IAuthUser, invite: InviteDoc): void {
    this.cache.set(user.email ? `email:${user.email.toLowerCase()}` : `sub:${user.sub}`, { invite, at: this.now() });
  }
}
