import type { Container } from '../container.mjs';
import { logger } from '../config/logger.mjs';

/** The scheduled job: every user's active topics in turn, then a subscription run for each user who connected YouTube. Failures in one step don't stop the next. */
export async function runDailyDigest(c: Pick<Container, 'repos' | 'runner' | 'subscriptionRunner'>): Promise<void> {
  const topics = await c.repos.topics.listActive();
  logger.info('Daily digest started', { topics: topics.length });
  for (const topic of topics) {
    try {
      await c.runner.runNow(topic);
    } catch (err: unknown) {
      logger.error('Topic run failed in daily job', { topic: topic.name, err: err instanceof Error ? err.message : String(err) });
    }
  }
  const users = await c.subscriptionRunner.connectedUsers();
  for (const userId of users) {
    try {
      const runId = await c.subscriptionRunner.runNow(userId);
      logger.info(runId ? 'Subscription run finished' : 'Subscription run skipped: YouTube not connected', { runId });
    } catch (err: unknown) {
      logger.error('Subscription run failed in daily job', { err: err instanceof Error ? err.message : String(err) });
    }
  }
  logger.info('Daily digest finished');
}
