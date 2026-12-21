import { Cron } from 'croner';
import { loadEnv } from '../config/env.mjs';
import { logger } from '../config/logger.mjs';
import { buildContainer } from '../container.mjs';
import { runDailyDigest } from '../jobs/daily-digest.job.mjs';
import { createApp } from './app.mjs';

const env = loadEnv();
const container = buildContainer(env);
await container.mongo.connect();

const app = createApp(container).listen(env.PORT);
logger.info(`API listening on http://localhost:${env.PORT} (docs at /swagger)`);

const schedule: Cron | null = env.DIGEST_CRON
  ? new Cron(env.DIGEST_CRON, { timezone: env.DIGEST_TZ, protect: true }, () => {
    runDailyDigest(container).catch((err: unknown) => {
      logger.error('Scheduled digest crashed', { err: err instanceof Error ? err.message : String(err) });
    });
  })
  : null;
if (schedule) logger.info('Daily digest scheduled', { cron: env.DIGEST_CRON, tz: env.DIGEST_TZ, next: schedule.nextRun()?.toISOString() ?? null });

const shutdown = async (): Promise<void> => {
  schedule?.stop();
  await app.stop();
  await container.mongo.close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
