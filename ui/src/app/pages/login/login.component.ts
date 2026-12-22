import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '@auth0/auth0-angular';
import { AuthErrorService } from '../../auth/auth-error.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  private readonly auth: AuthService = inject(AuthService);
  private readonly route: ActivatedRoute = inject(ActivatedRoute);
  readonly authError: AuthErrorService = inject(AuthErrorService);

  signIn(): void {
    const returnUrl: string = this.route.snapshot.queryParamMap.get('returnUrl') ?? '/topics';
    this.authError.clear();
    this.auth
      .loginWithRedirect({ appState: { target: returnUrl } })
      .subscribe();
  }
}
