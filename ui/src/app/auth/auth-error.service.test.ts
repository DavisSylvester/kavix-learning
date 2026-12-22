import { describe, it, expect } from 'bun:test';
import { describeAuthError } from './auth-error.service';

describe('describeAuthError', () => {
  it('explains an allowlist denial readably', () => {
    const msg: string = describeAuthError('access_denied', 'User is not on the allowlist');
    expect(msg).toContain('Access denied');
    expect(msg).toContain('allowlist');
  });

  it('falls back to a generic sign-in failure', () => {
    expect(describeAuthError('server_error', 'boom')).toBe('Sign-in failed: boom');
    expect(describeAuthError('x', null)).toBe('Sign-in failed (x)');
  });
});
