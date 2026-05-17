import { Elysia } from "elysia";
import { count, countDistinct, avg, sql } from "drizzle-orm";
import { db } from "../../repository/db.mts";
import { videos, topics, ratings, runs, runVideos } from "../../repository/schema.mts";

export const statsRouter = new Elysia().get(
  "/stats",
  async () => {
    const today = new Date().toISOString().slice(0, 10);

    const [
      [totalVideosRow],
      [totalTopicsRow],
      [totalRatingsRow],
      [runsTodayRow],
      [videosDiscoveredTodayRow],
      [avgRatingRow],
    ] = await Promise.all([
      db.select({ value: count() }).from(videos),
      db.select({ value: count() }).from(topics),
      db.select({ value: count() }).from(ratings),
      db
        .select({ value: count() })
        .from(runs)
        .where(sql`date(${runs.startedAt}) = ${today}`),
      db
        .select({ value: countDistinct(runVideos.videoId) })
        .from(runVideos)
        .innerJoin(runs, sql`${runVideos.runId} = ${runs.id}`)
        .where(sql`date(${runs.startedAt}) = ${today}`),
      db.select({ value: avg(ratings.rating) }).from(ratings),
    ]);

    const rawAvg = avgRatingRow?.value ?? null;
    const avgRating =
      rawAvg === null ? 0 : Math.round(Number(rawAvg) * 10) / 10;

    return {
      totalVideos: totalVideosRow?.value ?? 0,
      totalTopics: totalTopicsRow?.value ?? 0,
      totalRatings: totalRatingsRow?.value ?? 0,
      runsToday: runsTodayRow?.value ?? 0,
      videosDiscoveredToday: videosDiscoveredTodayRow?.value ?? 0,
      avgRating,
    };
  },
  {
    detail: { summary: "Get dashboard statistics" },
  },
);
