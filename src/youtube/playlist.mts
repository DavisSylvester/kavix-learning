import { google } from "googleapis";
import type { OAuth2Client } from "google-auth-library";
import { logger } from "../config/logger.mjs";

/**
 * Creates a YouTube playlist and adds videos to it in order.
 * Returns the playlist URL.
 */
export async function createYouTubePlaylist(
  auth: OAuth2Client,
  title: string,
  description: string,
  videoIds: string[],
): Promise<string> {
  const youtube = google.youtube({ version: "v3", auth });

  // Create the playlist
  const playlistRes = await youtube.playlists.insert({
    part: ["snippet", "status"],
    requestBody: {
      snippet: {
        title,
        description,
      },
      status: {
        privacyStatus: "private",
      },
    },
  });

  const playlistId = playlistRes.data.id;
  if (!playlistId) {
    throw new Error("Failed to create playlist — no ID returned");
  }

  logger.info(`Created playlist "${title}" (${playlistId})`);

  // Add videos in order
  let added = 0;
  for (const videoId of videoIds) {
    try {
      await youtube.playlistItems.insert({
        part: ["snippet"],
        requestBody: {
          snippet: {
            playlistId,
            resourceId: {
              kind: "youtube#video",
              videoId,
            },
          },
        },
      });
      added++;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn(`Failed to add ${videoId} to playlist: ${message}`);
    }
  }

  logger.info(`Added ${added}/${videoIds.length} videos to playlist`);

  const playlistUrl = `https://youtube.com/playlist?list=${playlistId}`;
  return playlistUrl;
}
