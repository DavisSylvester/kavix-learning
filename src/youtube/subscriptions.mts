import { google, type youtube_v3 } from "googleapis";
import type { OAuth2Client } from "google-auth-library";
import { logger } from "../config/logger.mjs";

interface Subscription {
  channelId: string;
  channelTitle: string;
  uploadsPlaylistId: string;
}

/**
 * Fetches all YouTube subscriptions for the authenticated user.
 * Paginates through all results (50 per page).
 */
export async function fetchAllSubscriptions(
  auth: OAuth2Client,
): Promise<Subscription[]> {
  const youtube = google.youtube({ version: "v3", auth });
  const subscriptions: Subscription[] = [];
  let pageToken: string | undefined;

  do {
    const res: { data: youtube_v3.Schema$SubscriptionListResponse } =
      await youtube.subscriptions.list({
        part: ["snippet"],
        mine: true,
        maxResults: 50,
        pageToken,
      });

    for (const item of res.data.items ?? []) {
      const channelId = item.snippet?.resourceId?.channelId;
      const channelTitle = item.snippet?.title;

      if (!channelId || !channelTitle) continue;

      subscriptions.push({
        channelId,
        channelTitle,
        // YouTube uploads playlist ID = replace "UC" prefix with "UU"
        uploadsPlaylistId: `UU${channelId.slice(2)}`,
      });
    }

    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);

  logger.info(`Fetched ${subscriptions.length} subscriptions`);
  return subscriptions;
}
