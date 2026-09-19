import { google, type youtube_v3 } from "googleapis";
import type { OAuth2Client } from "google-auth-library";
import type { Video } from "../interfaces/i-video.mjs";
import { logger } from "../config/logger.mjs";
import { getBlockedIds, getShortsOverrides, getChannelShortsHints } from "../data/preferences.mjs";

function parseIsoDurationSeconds(duration: string): number {
  const m = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return (
    parseInt(m[1] ?? "0", 10) * 3600 +
    parseInt(m[2] ?? "0", 10) * 60 +
    parseInt(m[3] ?? "0", 10)
  );
}

function formatDuration(duration: string): string {
  const totalSeconds = parseIsoDurationSeconds(duration);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Fetches yesterday's videos from a channel's uploads playlist.
 * Returns only videos published on the target date (CST).
 */
async function fetchChannelUploads(
  youtube: youtube_v3.Youtube,
  playlistId: string,
  channelTitle: string,
  targetDates: string[],
): Promise<Video[]> {
  const videos: Video[] = [];

  try {
    const res = await youtube.playlistItems.list({
      part: ["snippet", "contentDetails"],
      playlistId,
      maxResults: targetDates.length > 1 ? 20 : 10,
    });

    const videoIds: string[] = [];
    const snippetMap = new Map<string, youtube_v3.Schema$PlaylistItemSnippet>();

    for (const item of res.data.items ?? []) {
      const videoId = item.contentDetails?.videoId;
      const publishedAt = item.snippet?.publishedAt ?? item.contentDetails?.videoPublishedAt;

      if (!videoId || !publishedAt) continue;

      // Check if the video was published on any of the target dates (CST)
      const pubDate = new Date(publishedAt);
      const cstDate = pubDate.toLocaleDateString("en-CA", { timeZone: "America/Chicago" });

      if (!targetDates.includes(cstDate)) continue;

      videoIds.push(videoId);
      if (item.snippet) {
        snippetMap.set(videoId, item.snippet);
      }
    }

    if (videoIds.length === 0) return videos;

    // Fetch video details for duration
    const detailsRes = await youtube.videos.list({
      part: ["contentDetails", "snippet"],
      id: videoIds,
    });

    for (const detail of detailsRes.data.items ?? []) {
      if (!detail.id) continue;

      const snippet = snippetMap.get(detail.id) ?? detail.snippet;
      const duration = detail.contentDetails?.duration ?? "PT0S";
      const totalSeconds = parseIsoDurationSeconds(duration);
      const isShort = totalSeconds > 0 && totalSeconds <= 60;

      videos.push({
        videoId: detail.id,
        title: snippet?.title ?? "Unknown",
        description: snippet?.description ?? "",
        channelId: snippet?.channelId ?? "",
        channelTitle,
        publishedAt: snippet?.publishedAt ?? "",
        thumbnailUrl:
          detail.snippet?.thumbnails?.medium?.url ??
          detail.snippet?.thumbnails?.default?.url ??
          "",
        url: `https://youtube.com/watch?v=${detail.id}`,
        duration: formatDuration(duration),
        isShort,
      });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.warn(`Failed to fetch uploads for ${channelTitle}: ${message}`);
  }

  return videos;
}

/**
 * Fetches yesterday's videos from all subscribed channels.
 * Processes channels in batches to avoid rate limits.
 */
export async function fetchYesterdaysVideos(
  auth: OAuth2Client,
  subscriptions: Array<{ channelTitle: string; uploadsPlaylistId: string }>,
): Promise<Video[]> {
  const youtube = google.youtube({ version: "v3", auth });

  // Calculate target date(s) in CST
  // On Monday, fetch Saturday + Sunday. Otherwise fetch yesterday only.
  const now = new Date();
  const cstNow = new Date(now.toLocaleString("en-US", { timeZone: "America/Chicago" }));
  const dayOfWeek = cstNow.getDay(); // 0=Sun, 1=Mon, ...

  const targetDates: string[] = [];
  if (dayOfWeek === 1) {
    // Monday — fetch Saturday and Sunday
    const saturday = new Date(cstNow);
    saturday.setDate(saturday.getDate() - 2);
    const sunday = new Date(cstNow);
    sunday.setDate(sunday.getDate() - 1);
    targetDates.push(saturday.toISOString().split("T")[0]!);
    targetDates.push(sunday.toISOString().split("T")[0]!);
    logger.info(`Monday — fetching weekend videos: ${targetDates.join(", ")} (CST)`);
  } else {
    cstNow.setDate(cstNow.getDate() - 1);
    targetDates.push(cstNow.toISOString().split("T")[0]!);
    logger.info(`Fetching videos published on ${targetDates[0]} (CST)`);
  }

  const allVideos: Video[] = [];
  const batchSize = 10;

  for (let i = 0; i < subscriptions.length; i += batchSize) {
    const batch = subscriptions.slice(i, i + batchSize);

    const batchResults = await Promise.all(
      batch.map((sub) =>
        fetchChannelUploads(youtube, sub.uploadsPlaylistId, sub.channelTitle, targetDates),
      ),
    );

    for (const videos of batchResults) {
      allVideos.push(...videos);
    }

    logger.debug(`Processed ${Math.min(i + batchSize, subscriptions.length)}/${subscriptions.length} channels`);
  }

  // Apply shorts overrides
  const shortsOverrides = await getShortsOverrides();
  const channelShortsHints = await getChannelShortsHints();
  for (const video of allVideos) {
    if (!video.isShort && (shortsOverrides.has(video.videoId) || channelShortsHints.has(video.channelTitle))) {
      video.isShort = true;
    }
  }

  // Filter out blocked videos and channels
  const { videoIds: blockedVideoIds, channelIds: blockedChannelIds } = await getBlockedIds();
  const filtered = allVideos.filter((v) => {
    if (blockedVideoIds.has(v.videoId)) {
      logger.debug(`Skipping blocked video: ${v.title}`);
      return false;
    }
    if (blockedChannelIds.has(v.channelId)) {
      logger.debug(`Skipping blocked channel: ${v.channelTitle}`);
      return false;
    }
    return true;
  });

  const blockedCount = allVideos.length - filtered.length;
  const shorts = filtered.filter((v) => v.isShort);
  const longForm = filtered.filter((v) => !v.isShort);
  logger.info(`Found ${longForm.length} videos + ${shorts.length} Shorts${blockedCount > 0 ? ` (${blockedCount} blocked)` : ""}`);

  return filtered;
}
