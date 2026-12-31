import { describe, it, expect } from 'bun:test';
import { inviteStatusClass, inviteStatusLabel, methodLabel, normalizeEmail, sortInvites, withInvite } from './invite-logic';
import type { IInvite } from '../interfaces';

const invite = (over: Partial<IInvite> = {}): IInvite => ({
  email: 'a@example.com',
  name: null,
  method: 'google',
  status: 'active',
  invitedAt: '2026-12-30T10:00:00.000Z',
  lastSeenAt: null,
  revokedAt: null,
  ...over,
});

describe('normalizeEmail', () => {
  it('trims and lower-cases a valid address', () => {
    expect(normalizeEmail('  Carol@Example.COM ')).toBe('carol@example.com');
  });

  it('refuses things that are not addresses', () => {
    expect(normalizeEmail('')).toBeNull();
    expect(normalizeEmail('carol')).toBeNull();
    expect(normalizeEmail('carol@example')).toBeNull();
    expect(normalizeEmail('ca rol@example.com')).toBeNull();
  });
});

describe('status and method labels', () => {
  it('tells invited, active and revoked apart', () => {
    expect(inviteStatusLabel(invite())).toBe('Invited, not signed in yet');
    expect(inviteStatusLabel(invite({ lastSeenAt: '2026-12-30T11:00:00.000Z' }))).toBe('Active');
    expect(inviteStatusLabel(invite({ status: 'revoked', lastSeenAt: '2026-12-30T11:00:00.000Z' }))).toBe('Access revoked');
    expect(inviteStatusClass(invite())).toBe('text-bg-warning');
    expect(inviteStatusClass(invite({ status: 'revoked' }))).toBe('text-bg-secondary');
  });

  it('names the sign-in method', () => {
    expect(methodLabel(invite())).toBe('Google sign-in');
    expect(methodLabel(invite({ method: 'password' }))).toBe('Email and password');
  });
});

describe('list order', () => {
  it('puts active people first, newest invite first', () => {
    const rows = sortInvites([
      invite({ email: 'old@example.com', invitedAt: '2026-12-01T00:00:00.000Z' }),
      invite({ email: 'gone@example.com', status: 'revoked', invitedAt: '2026-12-31T00:00:00.000Z' }),
      invite({ email: 'new@example.com', invitedAt: '2026-12-29T00:00:00.000Z' }),
    ]);
    expect(rows.map((r) => r.email)).toEqual(['new@example.com', 'old@example.com', 'gone@example.com']);
  });

  it('replaces a changed person in place of the old row', () => {
    const rows = withInvite([invite(), invite({ email: 'b@example.com' })], invite({ status: 'revoked' }));
    expect(rows).toHaveLength(2);
    expect(rows.at(-1)).toMatchObject({ email: 'a@example.com', status: 'revoked' });
  });
});
