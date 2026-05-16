import { eq, sql, desc, and, type SQL } from "drizzle-orm";
import { db } from "../../repository/db.mts";
import { runs, runVideos, videos, topics } from "../../repository/schema.mts";

export interface ListRunsParams {
  page: number;
  pageSize: number;
  topicId?: number;
  status?: string;
}

export interface RunRow {
  id: string;
  topicId: number;
  topicName: string | null;
  startedAt: string;
  finishedAt: string | null;
  status: string;
  discoveredCount: number;
  shortlistedCount: number;
  emailedCount: number;
  htmlPath: string | null;
  logPath: string | null;
  lastPublishedAfter: string | null;
}

export interface ListRunsResult {
  runs: RunRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface RunVideoRow {
  videoId: string;
  title: string;
  channelId: string | null;
  channelTitle: string | null;
  publishedAt: string;
  url: string;
  description: string | null;
  thumbnailUrl: string | null;
  isShort: number;
  defaultLanguage: string;
  ruleScore: number;
  llmScore: number;
  finalScore: number;
  reason: string | null;
  summary: string | null;
  includedInEmail: number;
  rankPosition: number | null;
  queryText: string;
}

export interface RunVideosResult {
  videos: RunVideoRow[];
  total: number;
}

export async function listRuns(params: ListRunsParams): Promise<ListRunsResult> {
  const { page, pageSize, topicId, status } = params;
  const offset = (page - 1) * pageSize;

  const filters: SQL[] = [];
  if (topicId !== undefined) {
    filters.push(eq(runs.topicId, topicId));
  }
  if (status !== undefined) {
    filters.push(eq(runs.status, status));
  }

  const whereClause = filters.length > 0 ? and(...filters) : undefined;

  const runFields = {
    id: runs.id,
    topicId: runs.topicId,
    topicName: topics.name,
    startedAt: runs.startedAt,
    finishedAt: runs.finishedAt,
    status: runs.status,
    discoveredCount: runs.discoveredCount,
    shortlistedCount: runs.shortlistedCount,
    emailedCount: runs.emailedCount,
    htmlPath: runs.htmlPath,
    logPath: runs.logPath,
    lastPublishedAfter: runs.lastPublishedAfter,
  } as const;

  const [runRows, totalResult] = await Promise.all([
    db
      .select(runFields)
      .from(runs)
      .leftJoin(topics, eq(runs.topicId, topics.id))
      .where(whereClause)
      .orderBy(desc(runs.startedAt))
      .limit(pageSize)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)` })
      .from(runs)
      .where(whereClause),
  ]);

  return {
    runs: runRows as RunRow[],
    total: totalResult[0]?.count ?? 0,
    page,
    pageSize,
  };
}

export async function getRunById(id: string): Promise<RunRow | null> {
  const run = await db
    .select({
      id: runs.id,
      topicId: runs.topicId,
      topicName: topics.name,
      startedAt: runs.startedAt,
      finishedAt: runs.finishedAt,
      status: runs.status,
      discoveredCount: runs.discoveredCount,
      shortlistedCount: runs.shortlistedCount,
      emailedCount: runs.emailedCount,
      htmlPath: runs.htmlPath,
      logPath: runs.logPath,
      lastPublishedAfter: runs.lastPublishedAfter,
    })
    .from(runs)
    .leftJoin(topics, eq(runs.topicId, topics.id))
    .where(eq(runs.id, id))
    .limit(1)
    .then((rows) => rows[0]);

  return (run as RunRow) ?? null;
}

export async function getRunVideos(runId: string): Promise<RunVideosResult | null> {
  const run = await db
    .select({ id: runs.id })
    .from(runs)
    .where(eq(runs.id, runId))
    .limit(1)
    .then((rows) => rows[0]);

  if (!run) {
    return null;
  }

  const videoRows = await db
    .select({
      videoId: videos.videoId,
      title: videos.title,
      channelId: videos.channelId,
      channelTitle: videos.channelTitle,
      publishedAt: videos.publishedAt,
      url: videos.url,
      description: videos.description,
      thumbnailUrl: videos.thumbnailUrl,
      isShort: videos.isShort,
      defaultLanguage: videos.defaultLanguage,
      ruleScore: runVideos.ruleScore,
      llmScore: runVideos.llmScore,
      finalScore: runVideos.finalScore,
      reason: runVideos.reason,
      summary: runVideos.summary,
      includedInEmail: runVideos.includedInEmail,
      rankPosition: runVideos.rankPosition,
      queryText: runVideos.queryText,
    })
    .from(runVideos)
    .innerJoin(videos, eq(runVideos.videoId, videos.videoId))
    .where(eq(runVideos.runId, runId))
    .orderBy(desc(runVideos.finalScore));

  return {
    videos: videoRows as RunVideoRow[],
    total: videoRows.length,
  };
}
