import { Observable, timer } from 'rxjs';
import { switchMap, takeWhile } from 'rxjs/operators';
import type { IRun } from '../interfaces';
import { ApiService } from './api.service';

/** Emits the run every `everyMs` until it is no longer `running` (the last emission is the final state). */
export function pollRun(api: ApiService, runId: string, everyMs: number = 3000): Observable<IRun> {
  return timer(0, everyMs).pipe(
    switchMap((): Observable<IRun> => api.getRun(runId)),
    takeWhile((run: IRun): boolean => run.status === 'running', true),
  );
}
