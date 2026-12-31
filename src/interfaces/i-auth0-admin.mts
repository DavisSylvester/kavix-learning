/** The few Auth0 Management API calls the invite page needs (an M2M client with user scopes). */
export interface IAuth0Admin {
  /** False when no Management API client is configured; password invites and Auth0 blocking are then unavailable. */
  readonly enabled: boolean;
  /** Creates a user in the invite-only database connection (or finds the one that already exists). Returns its Auth0 user id. */
  createPasswordUser(email: string, name: string | null): Promise<string>;
  /** A one-time link where the user sets their password; it then sends them to `resultUrl`. */
  passwordTicket(userId: string, resultUrl: string): Promise<string>;
  /** Auth0 user ids with this email, in any connection. */
  userIdsByEmail(email: string): Promise<string[]>;
  /** Blocks (or unblocks) a user from signing in. */
  setBlocked(userId: string, blocked: boolean): Promise<void>;
}
