import { Type, type Static } from '@sinclair/typebox';

/** What the topic tuner (Claude) returns after looking at a user's recent feedback on one topic. */
export const SuggestionActionSchema = Type.Union([
  Type.Literal('add'),
  Type.Literal('replace'),
  Type.Literal('deactivate'),
  Type.Literal('add_exclusion'),
]);
export type SuggestionAction = Static<typeof SuggestionActionSchema>;

export const TunerSuggestionSchema = Type.Object({
  action: SuggestionActionSchema,
  /** The existing query this changes (replace, deactivate, add_exclusion); null for add. */
  queryId: Type.Union([Type.String(), Type.Null()]),
  /** New query text (add, replace) or the word to exclude (add_exclusion); null for deactivate. */
  after: Type.Union([Type.String(), Type.Null()]),
  rationale: Type.String(),
});
export type TunerSuggestion = Static<typeof TunerSuggestionSchema>;

export const TuningResultSchema = Type.Object({
  /** Short plain lines: what this user wants from the topic. */
  wants: Type.Array(Type.String(), { maxItems: 6 }),
  /** Short plain lines: what this user keeps passing on. */
  avoids: Type.Array(Type.String(), { maxItems: 6 }),
  /** One YouTube search query that should find better videos right now. */
  refinedQuery: Type.String(),
  /** Proposed changes to the topic's saved queries (may be empty). */
  suggestions: Type.Array(TunerSuggestionSchema, { maxItems: 4 }),
});
export type TuningResult = Static<typeof TuningResultSchema>;

export const QuerySuggestionSchema = Type.Object({
  id: Type.String(),
  topicId: Type.String(),
  userId: Type.String(),
  action: SuggestionActionSchema,
  queryId: Type.Union([Type.String(), Type.Null()]),
  before: Type.Union([Type.String(), Type.Null()]),
  after: Type.Union([Type.String(), Type.Null()]),
  rationale: Type.String(),
  evidenceVideoIds: Type.Array(Type.String()),
  status: Type.Union([Type.Literal('pending'), Type.Literal('accepted'), Type.Literal('rejected')]),
  createdAt: Type.String(),
  decidedAt: Type.Union([Type.String(), Type.Null()]),
});
export type QuerySuggestion = Static<typeof QuerySuggestionSchema>;

export const TopicProfileSchema = Type.Object({
  userId: Type.String(),
  topicId: Type.String(),
  wants: Type.Array(Type.String()),
  avoids: Type.Array(Type.String()),
  version: Type.Number(),
  updatedAt: Type.Union([Type.String(), Type.Null()]),
});
export type TopicProfile = Static<typeof TopicProfileSchema>;
