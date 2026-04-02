import { google } from "googleapis";
import type { OAuth2Client } from "google-auth-library";
import { logger } from "../config/logger.mjs";

/**
 * Finds the subscription ID for a given channel, then deletes it.
 * Requires youtube.force-ssl scope on the OAuth client.
 */
export async function unsubscribeFromChannel(
  auth: OAuth2Client,
  channelId: string,
): Promise<{ success: boolean; channelTitle: string }> {
  const youtube = google.youtube({ version: "v3", auth });

  // Find the subscription ID for this channel
  const res = await youtube.subscriptions.list({
    part: ["snippet"],
    mine: true,
    forChannelId: channelId,
  });

  const subscription = res.data.items?.[0];
  if (!subscription?.id) {
    logger.warn(`No subscription found for channel ${channelId}`);
    return { success: false, channelTitle: "Unknown" };
  }

  const channelTitle = subscription.snippet?.title ?? "Unknown";

  // Delete the subscription
  await youtube.subscriptions.delete({ id: subscription.id });

  logger.info(`Unsubscribed from ${channelTitle} (${channelId})`);
  return { success: true, channelTitle };
}
