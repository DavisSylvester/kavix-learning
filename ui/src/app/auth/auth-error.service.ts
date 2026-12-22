import { Injectable, inject, signal } from '@angular/core';
import { AuthService } from '@auth0/auth0-angular';

const STORAGE_KEY = 'ydd-auth-error';

/** Turns an Auth0 error code/description into a message a person can act on. */
export function describeAuthError(code: string | null, description: string | null): string {
  const text: string = `${code ?? ''} ${description ?? ''}`.toLowerCase();

  if (code === 'access_denied' || text.includes('access_denied') || text.includes('not allowed')) {
    return (
      'Access denied. This account is not on the allowlist for YouTube Daily Digest. ' +
      'Ask the owner to add your email, then try again.' +
      (description ? ` (${description})` : '')
    );
  }
  if (text.includes('unauthorized') || text.includes('verify')) {
    return `Sign-in was rejected${description ? `: ${description}` : '.'} Verify your email address and try again.`;
  }
  return `Sign-in failed${description ? `: ${description}` : code ? ` (${code})` : '.'}`;
}

/**
 * Reads the `?error=...&error_description=...` Auth0 callback query before the router
 * strips it, so the login page can show it.
 */
export function captureAuthCallbackError(): void {
  if (typeof window === 'undefined') return;
  const params: URLSearchParams = new URLSearchParams(window.location.search);
  const code: string | null = params.get('error');
  if (!code) return;
  try {
    sessionStorage.setItem(
      STORAGE_KEY,
      describeAuthError(code, params.get('error_description')),
    );
  } catch {
    // storage unavailable: error$ still reports it
  }
}

@Injectable({ providedIn: 'root' })
export class AuthErrorService {
  private readonly auth: AuthService = inject(AuthService);

  readonly message = signal<string | null>(null);

  constructor() {
    try {
      const stored: string | null = sessionStorage.getItem(STORAGE_KEY);
      if (stored) this.message.set(stored);
    } catch {
      // ignore
    }
    this.auth.error$.subscribe((err: Error): void => {
      const e: Error & { error?: string; error_description?: string } = err;
      this.message.set(describeAuthError(e.error ?? null, e.error_description ?? e.message ?? null));
    });
  }

  clear(): void {
    this.message.set(null);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}
