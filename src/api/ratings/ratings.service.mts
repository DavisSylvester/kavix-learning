import { eq } from "drizzle-orm";
import { db } from "../../repository/db.mts";
import { ratings } from "../../repository/schema.mts";

export interface SubmitRatingParams {
  topicId: number;
  videoId: string;
  rating: number;
  feedback?: string | null;
}

export interface RatingRow {
  id: number;
  topicId: number;
  videoId: string;
  rating: number;
  feedback: string | null;
  ratedAt: string;
}

export interface RatingsForVideoResult {
  ratings: RatingRow[];
  averageRating: number;
  total: number;
}

export async function submitRating(params: SubmitRatingParams): Promise<RatingRow> {
  const [inserted] = await db
    .insert(ratings)
    .values({
      topicId: params.topicId,
      videoId: params.videoId,
      rating: params.rating,
      feedback: params.feedback ?? null,
    })
    .returning();

  return inserted as RatingRow;
}

export async function getRatingsForVideo(videoId: string): Promise<RatingsForVideoResult> {
  const rows = await db
    .select()
    .from(ratings)
    .where(eq(ratings.videoId, videoId));

  const total = rows.length;
  const averageRating =
    total === 0
      ? 0
      : rows.reduce((sum, r) => sum + r.rating, 0) / total;

  return {
    ratings: rows as RatingRow[],
    averageRating,
    total,
  };
}
