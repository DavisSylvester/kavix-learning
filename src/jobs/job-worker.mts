import type { Job } from '../types/index.mjs';
import type { TopicRunnerService } from './topic-runner.service.mjs';
import type { SubscriptionRunnerService } from './subscription-runner.service.mjs';
import { logger } from '../config/logger.mjs';

/** Runs one job to completion. In AWS this is the worker Lambda; locally nothing calls it. */
export class JobWorker {

  public constructor(
    private readonly runner: TopicRunnerService,
    private readonly subscriptionRunner: SubscriptionRunnerService,
    private readonly daily: () => Promise<void>,
  ) {}

  public async handle(job: Job): Promise<void> {
    logger.info('Worker job started', { job: job.type });
    switch (job.type) {
      case 'topic':
        await this.runner.runPrepared(job.runId, job.topicId, new Date(job.publishedAfter));
        break;
      case 'subscription':
        await this.subscriptionRunner.runPrepared(job.runId, new Date(job.publishedAfter));
        break;
      case 'daily':
        await this.daily();
        break;
    }
    logger.info('Worker job finished', { job: job.type });
  }
}
