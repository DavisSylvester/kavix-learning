import type { IJobDispatcher } from '../interfaces/index.mjs';
import type { Job } from '../types/index.mjs';
import { logger } from '../config/logger.mjs';

/** Runs the job in this process without waiting for it (local dev, docker compose). */
export class InProcessJobDispatcher implements IJobDispatcher {

  public readonly mode: string = 'in-process';

  public async dispatch(job: Job, local: () => Promise<void>): Promise<void> {
    local().catch((err: unknown) => {
      logger.error('Background job crashed', { job: job.type, err: err instanceof Error ? err.message : String(err) });
    });
  }
}
