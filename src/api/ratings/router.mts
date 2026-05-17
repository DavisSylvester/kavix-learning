import { Elysia, t } from "elysia";
import { submitRating, getRatingsForVideo } from "./ratings.service.mts";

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
      const rating = await submitRating({
        topicId: body.topicId,
        videoId: body.videoId,
        rating: body.rating,
        feedback: body.feedback ?? null,
      });

      set.status = 201;
      return rating;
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
      return getRatingsForVideo(params.videoId);
    },
    {
      params: t.Object({ videoId: t.String() }),
      detail: { summary: "Get all ratings for a video" },
    },
  );
