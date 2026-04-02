import { logger } from "../config/logger.mjs";
import { createOAuth2Client } from "../auth/oauth.mjs";
import { fetchAllSubscriptions } from "../youtube/subscriptions.mjs";
import { fetchYesterdaysVideos } from "../youtube/videos.mjs";
import { classifyVideos } from "../categorize/classify.mjs";
import { renderDigestEmail } from "../digest/render.mjs";
import { sendDigestEmail } from "../notify/email.mjs";
import { sendTelegramDigest } from "../notify/telegram.mjs";
import { mkdir } from "node:fs/promises";

export async function runDigest(): Promise<void> {
  const startTime = Date.now();
  logger.info("Starting YouTube subscription digest");

  // 1. Authenticate
  const auth = createOAuth2Client();
  logger.info("OAuth2 client created");

  // 2. Fetch subscriptions
  const subscriptions = await fetchAllSubscriptions(auth);

  // 3. Fetch yesterday's videos
  const videos = await fetchYesterdaysVideos(auth, subscriptions);

  if (videos.length === 0) {
    logger.info("No new videos found yesterday. Skipping digest.");
    return;
  }

  // 4. Classify with Claude Sonnet
  const digest = await classifyVideos(videos);

  // 5. Render email HTML
  const html = renderDigestEmail(digest);

  // Save to disk
  await mkdir("reports", { recursive: true });
  const filename = `reports/digest-${new Date().toISOString().split("T")[0]}.html`;
  await Bun.write(filename, html);
  logger.info(`Digest saved to ${filename}`);

  // 6. Send email
  await sendDigestEmail(
    `📺 Daily Digest — ${digest.date} (${digest.totalVideos} videos + ${digest.totalShorts} shorts)`,
    html,
  );

  // 7. Send Telegram
  await sendTelegramDigest(digest);

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  logger.info(`Digest complete in ${elapsed}s — ${digest.totalVideos} videos + ${digest.totalShorts} shorts in ${digest.categories.length} categories`);
}

// Allow direct execution: bun src/jobs/run-digest.mts
if (import.meta.main) {
  runDigest().catch((err) => {
    logger.error(`Digest failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
