import { Type, type Static, type TNull, type TNumber, type TString, type TUnion } from '@sinclair/typebox';

/** Domain shapes returned by repositories (parsed on read) and by the API. */

const Nullable = <T extends TString | TNumber>(schema: T): TUnion<[T, TNull]> =>
  Type.Union([schema, Type.Null()]);

export const VideoSourceSchema = Type.Union([Type.Literal('topic'), Type.Literal('subscription')]);
export type VideoSource = Static<typeof VideoSourceSchema>;

export const RankerNameSchema = Type.Union([Type.Literal('local'), Type.Literal('claude')]);
export type RankerName = Static<typeof RankerNameSchema>;

export const TopicQuerySchema = Type.Object({
  id: Type.String(),
  queryText: Type.String(),
  priority: Type.Number(),
  isActive: Type.Boolean(),
});
export type TopicQuery = Static<typeof TopicQuerySchema>;

export const TopicSchema = Type.Object({
  id: Type.String(),
  /** Auth0 subject of the user the topic belongs to. */
  ownerId: Type.String(),
  name: Type.String(),
  slug: Type.String(),
  isActive: Type.Boolean(),
  /** Only videos published within this many days are searched and kept. Null = since the last run (first run: 1 day). */
  maxAgeDays: Nullable(Type.Number()),
  queries: Type.Array(TopicQuerySchema),
  createdAt: Type.String(),
});
export type Topic = Static<typeof TopicSchema>;

export const VideoSchema = Type.Object({
  videoId: Type.String(),
  title: Type.String(),
  description: Type.String(),
  channelId: Nullable(Type.String()),
  channelTitle: Nullable(Type.String()),
  publishedAt: Type.String(),
  url: Type.String(),
  thumbnailUrl: Nullable(Type.String()),
  firstSeenAt: Type.String(),
  isShort: Type.Boolean(),
  defaultLanguage: Type.String(),
  source: VideoSourceSchema,
  parentCategory: Nullable(Type.String()),
  subCategory: Nullable(Type.String()),
  /** Null when unknown (stored before durations were recorded). */
  durationSeconds: Nullable(Type.Number()),
});
export type Video = Static<typeof VideoSchema>;

export const RunStatusSchema = Type.Union([Type.Literal('running'), Type.Literal('success'), Type.Literal('failed')]);
export type RunStatus = Static<typeof RunStatusSchema>;

export const RunSchema = Type.Object({
  id: Type.String(),
  source: VideoSourceSchema,
  topicId: Nullable(Type.String()),
  topicName: Nullable(Type.String()),
  startedAt: Type.String(),
  finishedAt: Nullable(Type.String()),
  status: RunStatusSchema,
  discoveredCount: Type.Number(),
  shortlistedCount: Type.Number(),
  emailedCount: Type.Number(),
  publishedAfter: Nullable(Type.String()),
  ranker: Type.Union([RankerNameSchema, Type.Null()]),
  rankerNote: Nullable(Type.String()),
  htmlPath: Nullable(Type.String()),
  error: Nullable(Type.String()),
});
export type Run = Static<typeof RunSchema>;

export const RunVideoSchema = Type.Object({
  runId: Type.String(),
  topicId: Nullable(Type.String()),
  videoId: Type.String(),
  queryText: Type.String(),
  ruleScore: Type.Number(),
  llmScore: Type.Number(),
  finalScore: Type.Number(),
  reason: Nullable(Type.String()),
  summary: Nullable(Type.String()),
  tags: Type.Array(Type.String()),
  includedInEmail: Type.Boolean(),
  rankPosition: Nullable(Type.Number()),
});
export type RunVideo = Static<typeof RunVideoSchema>;

export const RunVideoDetailSchema = Type.Composite([VideoSchema, Type.Omit(RunVideoSchema, ['videoId'])]);
export type RunVideoDetail = Static<typeof RunVideoDetailSchema>;

export const RatingSchema = Type.Object({
  id: Type.String(),
  topicId: Nullable(Type.String()),
  videoId: Type.String(),
  rating: Type.Number({ minimum: 1, maximum: 5 }),
  feedback: Nullable(Type.String()),
  userId: Nullable(Type.String()),
  ratedAt: Type.String(),
});
export type Rating = Static<typeof RatingSchema>;

export const QueueItemSchema = Type.Object({
  id: Type.String(),
  userId: Type.String(),
  videoId: Type.String(),
  title: Type.String(),
  channelTitle: Nullable(Type.String()),
  thumbnailUrl: Nullable(Type.String()),
  position: Type.Number(),
  addedAt: Type.String(),
});
export type QueueItem = Static<typeof QueueItemSchema>;

export const PreferenceKindSchema = Type.Union([Type.Literal('channel'), Type.Literal('keyword'), Type.Literal('category')]);
export type PreferenceKind = Static<typeof PreferenceKindSchema>;

export const PreferenceSchema = Type.Object({
  kind: PreferenceKindSchema,
  topicId: Nullable(Type.String()),
  key: Type.String(),
  score: Type.Number(),
});
export type Preference = Static<typeof PreferenceSchema>;

export const StatsSchema = Type.Object({
  totalVideos: Type.Number(),
  totalTopics: Type.Number(),
  totalRatings: Type.Number(),
  runsToday: Type.Number(),
  videosDiscoveredToday: Type.Number(),
  avgRating: Type.Number(),
});
export type Stats = Static<typeof StatsSchema>;
