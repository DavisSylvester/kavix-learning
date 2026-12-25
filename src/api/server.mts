import { Cron } from 'croner';
import { loadEnv } from '../config/env.mjs';
import { loadAwsSecretInto } from '../config/aws-secret.mjs';
import { logger } from '../config/logger.mjs';
import { buildContainer } from '../container.mjs';
import { runDailyDigest } from '../jobs/daily-digest.job.mjs';
import { createApp } from './app.mjs';

// In AWS the runtime secrets come from Secrets Manager (APP_SECRET_ARN), read once per cold start.
const secretArn: string | undefined = Bun.env['APP_SECRET_ARN'];
if (secretArn) {
  const copied: number = await loadAwsSecretInto(secretArn, process.env);
  logger.info('Loaded app secret', { keys: copied });
}

const env = loadEnv();
const container = buildContainer(env);
await container.mongo.connect();

const app = createApp(container).listen(env.PORT);
logger.info(`API listening on http://localhost:${env.PORT} (docs at /swagger)`, { worker: env.WORKER_MODE, dispatcher: container.dispatcher.mode });

const schedule: Cron | null = env.DIGEST_CRON
  ? new Cron(env.DIGEST_CRON, { timezone: env.DIGEST_TZ, protect: true }, () => {
    runDailyDigest(container).catch((err: unknown) => {
      logger.error('Scheduled digest crashed', { err: err instanceof Error ? err.message : String(err) });
    });
  })
  : null;
const weeklySchedule: Cron | null = env.WEEKLY_CRON
  ? new Cron(env.WEEKLY_CRON, { timezone: env.DIGEST_TZ, protect: true }, () => {
    container.weekly.send().catch((err: unknown) => {
      logger.error('Scheduled weekly summary crashed', { err: err instanceof Error ? err.message : String(err) });
    });
  })
  : null;
if (weeklySchedule) logger.info('Weekly summary scheduled', { cron: env.WEEKLY_CRON, tz: env.DIGEST_TZ, next: weeklySchedule.nextRun()?.toISOString() ?? null });
if (schedule) logger.info('Daily digest scheduled', { cron: env.DIGEST_CRON, tz: env.DIGEST_TZ, next: schedule.nextRun()?.toISOString() ?? null });

const shutdown = async (): Promise<void> => {
  schedule?.stop();
  weeklySchedule?.stop();
  await app.stop();
  await container.mongo.close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
