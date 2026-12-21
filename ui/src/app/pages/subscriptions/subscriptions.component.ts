import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../services/api.service';
import { describeHttpError } from '../../services/http-error';
import { pollRun } from '../../services/poll-run';
import type { IRun, ISubscriptionStatus } from '../../interfaces';

@Component({
  selector: 'app-subscriptions',
  standalone: true,
  imports: [DatePipe, RouterLink],
  templateUrl: './subscriptions.component.html',
  styleUrl: './subscriptions.component.scss',
})
export class SubscriptionsComponent implements OnInit {
  private readonly api: ApiService = inject(ApiService);

  readonly status = signal<ISubscriptionStatus | null>(null);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly activeRun = signal<IRun | null>(null);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.getSubscriptionStatus().subscribe({
      next: (s: ISubscriptionStatus): void => {
        this.status.set(s);
        this.loading.set(false);
      },
      error: (err: unknown): void => {
        this.error.set(describeHttpError(err, 'Failed to load subscription status.'));
        this.loading.set(false);
      },
    });
  }

  connect(): void {
    this.notice.set(null);
    this.api.connectSubscriptions().subscribe({
      next: (res: { authUrl: string }): void => {
        window.open(res.authUrl, '_blank', 'noopener');
        this.notice.set('Finish connecting in the new tab, then press Refresh.');
      },
      error: (err: unknown): void => this.error.set(describeHttpError(err, 'Could not start the YouTube connection.')),
    });
  }

  runNow(): void {
    this.notice.set(null);
    this.error.set(null);
    this.api.runSubscriptions().subscribe({
      next: (res: { runId: string }): void => {
        pollRun(this.api, res.runId).subscribe({
          next: (run: IRun): void => this.activeRun.set(run),
          error: (err: unknown): void => this.error.set(describeHttpError(err, 'Lost track of the run.')),
          complete: (): void => this.load(),
        });
      },
      error: (err: unknown): void => this.error.set(describeHttpError(err, 'Could not start the subscription run.')),
    });
  }
}
