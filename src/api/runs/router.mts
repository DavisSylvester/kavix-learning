import { Elysia, t } from "elysia";
import { eq, sql, desc, and, SQL } from "drizzle-orm";
import { db } from "../../repository/db.mts";
import { runs, runVideos, videos, topics } from "../../repository/schema.mts";

export const runsRouter = new Elysia()
  .get(
    "/runs",
    async ({ query }) => {
      const page = Math.max(1, Number(query.page ?? 1));
      const pageSize = Math.min(100, Math.max(1, Number(query.pageSize ?? 20)));
      const offset = (page - 1) * pageSize;

      const filters: SQL[] = [];
      if (query.topicId !== undefined) {
        filters.push(eq(runs.topicId, Number(query.topicId)));
      }
      if (query.status !== undefined) {
        filters.push(eq(runs.status, query.status));
      }

      const whereClause = filters.length > 0 ? and(...filters) : undefined;

      const [runRows, totalResult] = await Promise.all([
        db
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
        runs: runRows,
        total: totalResult[0]?.count ?? 0,
        page,
        pageSize,
      };
    },
    {
      query: t.Object({
        topicId: t.Optional(t.String()),
        status: t.Optional(t.String()),
        page: t.Optional(t.String()),
        pageSize: t.Optional(t.String()),
      }),
      detail: { summary: "Get paginated list of runs, optionally filtered by topicId or status" },
    },
  )

  .get(
    "/runs/:id",
    async ({ params, set }) => {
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
        .where(eq(runs.id, params.id))
        .limit(1)
        .then((rows) => rows[0]);

      if (!run) {
        set.status = 404;
        return { error: "Run not found" };
      }

      return run;
    },
    {
      params: t.Object({ id: t.String() }),
      detail: { summary: "Get a single run by ID" },
    },
  )

  .get(
    "/runs/:id/videos",
    async ({ params, set }) => {
      const run = await db
        .select({ id: runs.id })
        .from(runs)
        .where(eq(runs.id, params.id))
        .limit(1)
        .then((rows) => rows[0]);

      if (!run) {
        set.status = 404;
        return { error: "Run not found" };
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
        .where(eq(runVideos.runId, params.id))
        .orderBy(desc(runVideos.finalScore));

      return {
        videos: videoRows,
        total: videoRows.length,
      };
    },
    {
      params: t.Object({ id: t.String() }),
      detail: { summary: "Get all scored videos for a run, ordered by finalScore descending" },
    },
  );
