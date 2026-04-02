import { Cron } from "croner";
import { logger } from "./config/logger.mjs";
import { startApiServer } from "./api/server.mjs";

logger.info("YouTube Subscription Digest — starting");
logger.info(`Timezone: ${Bun.env["TZ"] ?? "America/Chicago"}`);

// Start the API server
await startApiServer();

// Schedule: 5:00 AM CST daily
const job = new Cron("0 5 * * *", { timezone: "America/Chicago" }, async () => {
  logger.info("Cron triggered — running daily digest");
  try {
    const { runDigest } = await import("./jobs/run-digest.mjs");
    await runDigest();
  } catch (err) {
    logger.error(`Cron digest failed: ${err instanceof Error ? err.message : String(err)}`);
  }
});

const nextRun = job.nextRun();
logger.info(`Cron job scheduled: 5:00 AM CST daily`);
logger.info(`Next run: ${nextRun?.toLocaleString("en-US", { timeZone: "America/Chicago" }) ?? "unknown"}`);
logger.info("Press Ctrl+C to stop");

process.on("SIGINT", () => {
  job.stop();
  logger.info("Shutting down...");
  process.exit(0);
});
