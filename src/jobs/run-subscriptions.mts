import { loadEnv } from '../config/env.mjs';
import { logger } from '../config/logger.mjs';
import { buildContainer } from '../container.mjs';

/** Runs the YouTube subscriptions digest once for every user who connected YouTube. `bun src/jobs/run-subscriptions.mts` */
const container = buildContainer(loadEnv());
await container.mongo.connect();
try {
  const users = await container.subscriptionRunner.connectedUsers();
  if (users.length === 0) logger.info('Nobody has connected YouTube; nothing to do');
  for (const userId of users) {
    const runId = await container.subscriptionRunner.runNow(userId);
    logger.info('Subscription digest done', { runId });
  }
} finally {
  await container.mongo.close();
}
