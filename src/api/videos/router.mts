import { Elysia, t } from "elysia";
import { listVideos, deleteVideo } from "./videos.service.mts";

export const videosRouter = new Elysia().get(
  "/videos",
  async ({ query }) => {
    const page = Math.max(1, Number(query.page ?? 1));
    const pageSize = Math.min(200, Math.max(1, Number(query.pageSize ?? 50)));
    const date = query.date ?? null;
    const englishOnly = (query.englishOnly ?? "true") !== "false";

    return listVideos({ page, pageSize, date, englishOnly });
  },
  {
    query: t.Object({
      page: t.Optional(t.String()),
      pageSize: t.Optional(t.String()),
      date: t.Optional(t.String()),
      englishOnly: t.Optional(t.String()),
    }),
    detail: { summary: "Get videos filtered by date and/or language, paginated" },
  },
)
  .delete(
    "/videos/:videoId",
    async ({ params, set }) => {
      const { videoId } = params;

      const deleted = await deleteVideo(videoId);

      if (!deleted) {
        set.status = 404;
        return { error: "Video not found" };
      }

      return { success: true, deletedVideoId: videoId };
    },
    {
      params: t.Object({ videoId: t.String() }),
      body: t.Object({ reason: t.String({ minLength: 1 }) }),
      detail: { summary: "Delete a video and its associated run_videos and ratings records" },
    },
  );
