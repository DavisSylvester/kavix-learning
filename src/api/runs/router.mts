import { Elysia, t } from "elysia";
import { listRuns, getRunById, getRunVideos } from "./runs.service.mts";

export const runsRouter = new Elysia()
  .get(
    "/runs",
    async ({ query }) => {
      const page = Math.max(1, Number(query.page ?? 1));
      const pageSize = Math.min(100, Math.max(1, Number(query.pageSize ?? 20)));

      return listRuns({
        page,
        pageSize,
        topicId: query.topicId !== undefined ? Number(query.topicId) : undefined,
        status: query.status,
      });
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
      const run = await getRunById(params.id);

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
      const result = await getRunVideos(params.id);

      if (!result) {
        set.status = 404;
        return { error: "Run not found" };
      }

      return result;
    },
    {
      params: t.Object({ id: t.String() }),
      detail: { summary: "Get all scored videos for a run, ordered by finalScore descending" },
    },
  );
