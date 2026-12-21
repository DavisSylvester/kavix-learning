import { Type, type Static } from '@sinclair/typebox';

/** One video's assessment, as returned by any ranker (local AI server or Claude). */
export const RankResultSchema = Type.Object(
  {
    videoId: Type.String(),
    isEnglish: Type.Boolean(),
    relevanceScore: Type.Number(),
    summary: Type.String(),
    reason: Type.String(),
    tags: Type.Array(Type.String()),
    parentCategory: Type.String(),
    subCategory: Type.String(),
  },
  { additionalProperties: false },
);
export type RankResult = Static<typeof RankResultSchema>;

export const RankBatchResultSchema = Type.Object(
  { results: Type.Array(RankResultSchema) },
  { additionalProperties: false },
);
export type RankBatchResult = Static<typeof RankBatchResultSchema>;
