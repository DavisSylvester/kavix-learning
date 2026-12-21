import { Component, OnInit, inject } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { AsyncPipe, DecimalPipe } from '@angular/common';
import { AuthService } from '@auth0/auth0-angular';
import { filter, take } from 'rxjs';
import { StatsService } from './services/stats.service';
import { QueueStateService } from './services/queue-state.service';
import { AuthErrorService } from './auth/auth-error.service';
import { UserMenuComponent } from './components/user-menu/user-menu.component';
import { ServerStatusComponent } from './components/server-status/server-status.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    AsyncPipe,
    DecimalPipe,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    UserMenuComponent,
    ServerStatusComponent,
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements OnInit {
  readonly statsService: StatsService = inject(StatsService);
  readonly auth: AuthService = inject(AuthService);
  private readonly queueState: QueueStateService = inject(QueueStateService);
  // Constructed early so a callback error (e.g. allowlist denial) is captured.
  private readonly authError: AuthErrorService = inject(AuthErrorService);

  ngOnInit(): void {
    this.auth.isAuthenticated$
      .pipe(
        filter((ok: boolean): boolean => ok),
        take(1),
      )
      .subscribe((): void => {
        this.statsService.load();
        this.queueState.load();
      });
  }
}
