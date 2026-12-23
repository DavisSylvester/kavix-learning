import type { Job } from '../types/index.mjs';

/** Hands a prepared run to whatever executes background work. */
export interface IJobDispatcher {
  /** Where the work runs, for logs: `in-process` or `lambda`. */
  mode: string;
  /**
   * Starts the job and returns once it is handed off (not when it finishes).
   * `local` is the in-process way to run it; a remote dispatcher ignores it.
   */
  dispatch(job: Job, local: () => Promise<void>): Promise<void>;
}
