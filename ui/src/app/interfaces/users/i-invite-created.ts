import type { IInvite } from './i-invite';

export interface IInviteCreated {
  invite: IInvite;
  /** One-time link where an email/password invitee sets their password (null for Google invites). */
  setPasswordUrl: string | null;
}
