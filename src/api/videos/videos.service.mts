import { sql, or, eq } from "drizzle-orm";
import { db } from "../../repository/db.mts";
import { ratings, runVideos, videos } from "../../repository/schema.mts";

export interface ListVideosParams {
  page: number;
  pageSize: number;
  date: string | null;
  englishOnly: boolean;
  isShort: boolean | null;
  topicId: number | null;
}

export interface VideoRow {
  videoId: string;
  title: string;
  channelId: string | null;
  channelTitle: string | null;
  publishedAt: string;
  url: string;
  description: string | null;
  thumbnailUrl: string | null;
  firstSeenAt: string;
  isShort: number;
  defaultLanguage: string;
}

export interface ListVideosResult {
  videos: VideoRow[];
  total: number;
  page: number;
  pageSize: number;
}

export async function listVideos(params: ListVideosParams): Promise<ListVideosResult> {
  const { page, pageSize, date, englishOnly, isShort, topicId } = params;
  const offset = (page - 1) * pageSize;

  const dateFilter = date
    ? sql`date(${videos.firstSeenAt}) = ${date}`
    : sql`1=1`;

  const langFilter = englishOnly
    ? or(
        sql`${videos.defaultLanguage} = ''`,
        sql`${videos.defaultLanguage} LIKE 'en%'`,
      )!
    : sql`1=1`;

  const shortFilter = isShort !== null
    ? sql`${videos.isShort} = ${isShort ? 1 : 0}`
    : sql`1=1`;

  // Uses EXISTS subquery to avoid duplicate rows when a video appears in multiple runs
  const topicFilter = topicId !== null
    ? sql`EXISTS (
        SELECT 1 FROM run_videos rv
        WHERE rv.video_id = ${videos.videoId}
          AND rv.topic_id = ${topicId}
      )`
    : sql`1=1`;

  const whereClause = sql`(${dateFilter}) AND (${langFilter}) AND (${shortFilter}) AND (${topicFilter})`;

  const [allVideos, totalResult] = await Promise.all([
    db
      .select()
      .from(videos)
      .where(whereClause)
      .orderBy(sql`${videos.publishedAt} DESC`)
      .limit(pageSize)
      .offset(offset),
    db.select({ count: sql<number>`count(*)` }).from(videos).where(whereClause),
  ]);

  return {
    videos: allVideos as VideoRow[],
    total: totalResult[0]?.count ?? 0,
    page,
    pageSize,
  };
}

export async function deleteVideo(videoId: string): Promise<boolean> {
  const existing = await db
    .select({ videoId: videos.videoId })
    .from(videos)
    .where(eq(videos.videoId, videoId))
    .limit(1);

  if (existing.length === 0) {
    return false;
  }

  db.transaction((tx) => {
    tx.delete(runVideos).where(eq(runVideos.videoId, videoId)).run();
    tx.delete(ratings).where(eq(ratings.videoId, videoId)).run();
    tx.delete(videos).where(eq(videos.videoId, videoId)).run();
  });

  return true;
}
