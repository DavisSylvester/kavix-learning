import { Injectable, inject, signal, computed, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiService } from './api.service';
import { describeHttpError } from './http-error';
import type { IRun, IRunVideoDetail, IRunsResponse, IRunVideosResponse } from '../interfaces';

@Injectable({ providedIn: 'root' })
export class RunsStateService {
  private readonly api: ApiService = inject(ApiService);
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  readonly runs = signal<IRun[]>([]);
  readonly total = signal<number>(0);
  readonly page = signal<number>(1);
  readonly pageSize = signal<number>(20);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly selectedRunId = signal<string | null>(null);
  readonly selectedRunVideos = signal<IRunVideoDetail[]>([]);
  readonly loadingVideos = signal<boolean>(false);

  readonly totalPages = computed<number>(() =>
    Math.max(1, Math.ceil(this.total() / this.pageSize())),
  );

  loadRuns(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .getRuns({ page: this.page(), pageSize: this.pageSize() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res: IRunsResponse): void => {
          this.runs.set(res.data);
          this.total.set(res.count);
          this.loading.set(false);
        },
        error: (err: unknown): void => {
          this.error.set(describeHttpError(err, 'Failed to load runs.'));
          this.loading.set(false);
        },
      });
  }

  selectRun(runId: string): void {
    if (this.selectedRunId() === runId) {
      this.selectedRunId.set(null);
      this.selectedRunVideos.set([]);
      return;
    }
    this.selectedRunId.set(runId);
    this.loadingVideos.set(true);
    this.api
      .getRunVideos(runId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res: IRunVideosResponse): void => {
          this.selectedRunVideos.set(res.videos);
          this.loadingVideos.set(false);
        },
        error: (): void => {
          this.selectedRunVideos.set([]);
          this.loadingVideos.set(false);
        },
      });
  }

  prevPage(): void {
    if (this.page() > 1) {
      this.page.update((p) => p - 1);
      this.loadRuns();
    }
  }

  nextPage(): void {
    if (this.page() < this.totalPages()) {
      this.page.update((p) => p + 1);
      this.loadRuns();
    }
  }
}
