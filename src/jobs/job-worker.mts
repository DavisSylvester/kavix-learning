import type { Job } from '../types/index.mjs';
import type { TopicRunnerService } from './topic-runner.service.mjs';
import type { SubscriptionRunnerService } from './subscription-runner.service.mjs';
import type { TuningService } from '../tuning/tuning.service.mjs';
import type { WeeklySummaryService } from '../digest/weekly-summary.service.mjs';
import { logger } from '../config/logger.mjs';

/** Runs one job to completion. In AWS this is the worker Lambda; locally nothing calls it. */
export class JobWorker {

  public constructor(
    private readonly runner: TopicRunnerService,
    private readonly subscriptionRunner: SubscriptionRunnerService,
    private readonly daily: () => Promise<void>,
    private readonly tuning: TuningService,
    private readonly weekly: WeeklySummaryService,
  ) {}

  public async handle(job: Job): Promise<void> {
    logger.info('Worker job started', { job: job.type });
    switch (job.type) {
      case 'topic':
        await this.runner.runPrepared(job.runId, job.topicId, new Date(job.publishedAfter));
        break;
      case 'subscription':
        await this.subscriptionRunner.runPrepared(job.runId, job.userId, new Date(job.publishedAfter));
        break;
      case 'daily':
        await this.daily();
        break;
      case 'tune':
        await this.tuning.runDue(job.userId, job.topicId, job.generation);
        break;
      case 'weekly':
        await this.weekly.send();
        logger.info('Weekly summary finished');
        break;
    }
    logger.info('Worker job finished', { job: job.type });
  }
}
