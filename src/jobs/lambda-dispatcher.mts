import type { IJobDispatcher, ILambdaInvoker } from '../interfaces/index.mjs';
import type { Job } from '../types/index.mjs';
import { logger } from '../config/logger.mjs';

/**
 * Sends the job to the worker Lambda as an asynchronous invoke. The API function freezes as soon as
 * it answers, so background work must run in another invocation.
 */
export class LambdaJobDispatcher implements IJobDispatcher {

  public readonly mode: string = 'lambda';

  public constructor(
    private readonly invoker: ILambdaInvoker,
    private readonly workerFunctionName: string,
  ) {}

  public async dispatch(job: Job, _local: () => Promise<void>): Promise<void> {
    const statusCode: number = await this.invoker.invokeAsync(this.workerFunctionName, JSON.stringify(job));
    if (statusCode !== 202) throw new Error(`Worker invoke returned ${statusCode}`);
    logger.info('Job sent to worker', { job: job.type, function: this.workerFunctionName });
  }
}
