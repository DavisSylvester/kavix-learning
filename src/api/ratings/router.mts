import { Elysia, t } from "elysia";
import { eq } from "drizzle-orm";
import { db } from "../../repository/db.mts";
import { ratings } from "../../repository/schema.mts";

export const ratingsRouter = new Elysia()
  .onError(({ code, error, set }) => {
    if (code === "VALIDATION") {
      set.status = 400;
      return { error: "Bad Request", message: error.message };
    }
  })
  .post(
    "/ratings",
    async ({ body, set }) => {
      const inserted = await db
        .insert(ratings)
        .values({
          topicId: body.topicId,
          videoId: body.videoId,
          rating: body.rating,
          feedback: body.feedback ?? null,
        })
        .returning();

      set.status = 201;
      return inserted[0];
    },
    {
      body: t.Object({
        topicId: t.Number(),
        videoId: t.String(),
        rating: t.Number({ minimum: 1, maximum: 5 }),
        feedback: t.Optional(t.String()),
      }),
      detail: { summary: "Submit a rating for a video" },
    },
  )
  .get(
    "/videos/:videoId/ratings",
    async ({ params }) => {
      const rows = await db
        .select()
        .from(ratings)
        .where(eq(ratings.videoId, params.videoId));

      const total = rows.length;
      const averageRating =
        total === 0
          ? 0
          : rows.reduce((sum, r) => sum + r.rating, 0) / total;

      return {
        ratings: rows,
        averageRating,
        total,
      };
    },
    {
      params: t.Object({ videoId: t.String() }),
      detail: { summary: "Get all ratings for a video" },
    },
  );
