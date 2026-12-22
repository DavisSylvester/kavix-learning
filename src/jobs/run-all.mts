import { loadEnv } from '../config/env.mjs';
import { logger } from '../config/logger.mjs';
import { buildContainer } from '../container.mjs';

/** Daily job: runs every active topic in turn. `bun src/jobs/run-all.mts` */
const container = buildContainer(loadEnv());
await container.mongo.connect();
try {
  const topics = await container.repos.topics.listActive();
  logger.info('Running digest for active topics', { count: topics.length });
  for (const topic of topics) {
    await container.runner.runNow(topic);
  }
  logger.info('All topics processed');
} finally {
  await container.mongo.close();
}
