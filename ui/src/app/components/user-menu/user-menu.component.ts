import { Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { AuthService, User } from '@auth0/auth0-angular';

@Component({
  selector: 'app-user-menu',
  standalone: true,
  imports: [AsyncPipe],
  templateUrl: './user-menu.component.html',
  styleUrl: './user-menu.component.scss',
})
export class UserMenuComponent {
  readonly auth: AuthService = inject(AuthService);

  label(user: User | null | undefined): string {
    return user?.email ?? user?.name ?? 'Signed in';
  }

  signOut(): void {
    this.auth
      .logout({ logoutParams: { returnTo: window.location.origin } })
      .subscribe();
  }

  signIn(): void {
    this.auth.loginWithRedirect().subscribe();
  }
}
