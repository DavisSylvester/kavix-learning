import type { IInvite } from '../interfaces';

const EMAIL: RegExp = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A trimmed, lower-cased email, or null when it is not a plausible address. */
export function normalizeEmail(value: string): string | null {
  const email: string = value.trim().toLowerCase();
  return EMAIL.test(email) ? email : null;
}

/** How the Users list describes where someone stands. */
export function inviteStatusLabel(invite: IInvite): string {
  if (invite.status === 'revoked') return 'Access revoked';
  return invite.lastSeenAt ? 'Active' : 'Invited, not signed in yet';
}

/** Bootstrap badge colour for the status. */
export function inviteStatusClass(invite: IInvite): string {
  if (invite.status === 'revoked') return 'text-bg-secondary';
  return invite.lastSeenAt ? 'text-bg-success' : 'text-bg-warning';
}

export function methodLabel(invite: IInvite): string {
  return invite.method === 'google' ? 'Google sign-in' : 'Email and password';
}

/** Active people first (newest invite first), revoked ones last. */
export function sortInvites(invites: IInvite[]): IInvite[] {
  return [...invites].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    return b.invitedAt.localeCompare(a.invitedAt);
  });
}

/** Replaces (or adds) one person in the list after a change. */
export function withInvite(invites: IInvite[], changed: IInvite): IInvite[] {
  return sortInvites([...invites.filter((i) => i.email !== changed.email), changed]);
}
