import { Injectable, inject, signal, DestroyRef } from '@angular/core';
import { ApiService } from './api.service';

export type ServerStatus = 'checking' | 'ready' | 'down';

@Injectable({ providedIn: 'root' })
export class ServerStatusService {
  private readonly api: ApiService = inject(ApiService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  private timer: ReturnType<typeof setInterval> | null = null;

  readonly status = signal<ServerStatus>('checking');

  start(everyMs: number = 30000): void {
    if (this.timer) return;
    this.check();
    this.timer = setInterval((): void => this.check(), everyMs);
    this.destroyRef.onDestroy((): void => {
      if (this.timer) clearInterval(this.timer);
    });
  }

  check(): void {
    this.api.getReady().subscribe({
      next: (res: { status: string }): void => this.status.set(res.status === 'ready' ? 'ready' : 'down'),
      error: (): void => this.status.set('down'),
    });
  }
}
