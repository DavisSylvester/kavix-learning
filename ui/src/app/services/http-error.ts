import { HttpErrorResponse } from '@angular/common/http';

/** Human-readable message for an API failure; handles 401/404/409/503 gracefully. */
export function describeHttpError(err: unknown, fallback: string): string {
  if (!(err instanceof HttpErrorResponse)) return fallback;
  const body: { message?: string; error?: string } | null =
    typeof err.error === 'object' && err.error !== null
      ? (err.error as { message?: string; error?: string })
      : null;
  const detail: string | undefined = body?.message ?? body?.error;

  switch (err.status) {
    case 0:
      return 'Cannot reach the API. Is it running?';
    case 401:
      return 'Your session expired. Please sign in again.';
    case 404:
      return `${fallback} (not found or not available on this server yet).`;
    case 409:
      return detail ?? 'Connect your YouTube account first.';
    case 503:
      return 'The database is unavailable right now.';
    default:
      return detail ? `${fallback} ${detail}` : fallback;
  }
}
