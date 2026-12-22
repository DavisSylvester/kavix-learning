import { Injectable, inject, signal, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiService } from './api.service';
import type { IStats } from '../interfaces';

@Injectable({ providedIn: 'root' })
export class StatsService {
  private readonly api: ApiService = inject(ApiService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  readonly stats = signal<IStats | null>(null);

  load(): void {
    this.api
      .getStats()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s: IStats): void => {
          this.stats.set(s);
        },
        error: (): void => {
          // Stats bar is non-critical: silently ignore failures
        },
      });
  }
}
