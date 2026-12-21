import { loadEnv } from '../config/env.mjs';
import { logger } from '../config/logger.mjs';
import { buildContainer } from '../container.mjs';

/** Runs the YouTube subscriptions digest once. `bun src/jobs/run-subscriptions.mts` */
const container = buildContainer(loadEnv());
await container.mongo.connect();
try {
  const runId = await container.subscriptionRunner.runNow();
  logger.info(runId ? 'Subscription digest done' : 'YouTube is not connected; nothing to do', { runId });
} finally {
  await container.mongo.close();
}
