export type InviteMethod = 'google' | 'password';
export type InviteStatus = 'active' | 'revoked';

/** Someone the admin invited. */
export interface IInvite {
  email: string;
  name: string | null;
  method: InviteMethod;
  status: InviteStatus;
  invitedAt: string;
  /** Last time they used the app; null = not signed in yet. */
  lastSeenAt: string | null;
  revokedAt: string | null;
}
