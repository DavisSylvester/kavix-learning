import { Injectable, inject, signal, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiService } from './api.service';
import type { Stats } from '../models';

@Injectable({ providedIn: 'root' })
export class StatsService {
  private readonly api = inject(ApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly stats = signal<Stats | null>(null);

  load(): void {
    this.api
      .getStats()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s): void => {
          this.stats.set(s);
        },
        error: (): void => {
          // Stats bar is non-critical — silently ignore failures
        },
      });
  }
}
