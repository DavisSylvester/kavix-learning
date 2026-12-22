import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthService } from '@auth0/auth0-angular';
import { map } from 'rxjs';
import type { Observable } from 'rxjs';

/**
 * Like `authGuardFn`, but sends signed-out users to the /login landing page instead of
 * auto-redirecting to Auth0. That avoids a redirect loop when the allowlist Action denies access.
 */
export const authGuard: CanActivateFn = (_route, state): Observable<boolean | UrlTree> => {
  const auth: AuthService = inject(AuthService);
  const router: Router = inject(Router);

  return auth.isAuthenticated$.pipe(
    map((ok: boolean): boolean | UrlTree =>
      ok ? true : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } }),
    ),
  );
};
