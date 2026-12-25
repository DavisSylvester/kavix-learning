import { Type, type Static } from '@sinclair/typebox';

/** Thumbs-up / thumbs-down feedback with reason chips (replaces the 1-5 star rating). */

export const VerdictSchema = Type.Union([Type.Literal('up'), Type.Literal('down')]);
export type Verdict = Static<typeof VerdictSchema>;

export const DislikeReasonSchema = Type.Union([
  Type.Literal('no_match'),
  Type.Literal('off_topic'),
  Type.Literal('too_basic'),
  Type.Literal('too_advanced'),
  Type.Literal('clickbait'),
  Type.Literal('too_long'),
  Type.Literal('low_quality'),
  Type.Literal('shorts'),
  Type.Literal('livestream'),
  Type.Literal('reaction_review'),
  Type.Literal('not_channel'),
  Type.Literal('already_seen'),
]);
export type DislikeReason = Static<typeof DislikeReasonSchema>;

export const LikeReasonSchema = Type.Union([
  Type.Literal('great_depth'),
  Type.Literal('right_level'),
  Type.Literal('good_channel'),
  Type.Literal('more_like_this'),
]);
export type LikeReason = Static<typeof LikeReasonSchema>;

export const ReasonSchema = Type.Union([DislikeReasonSchema, LikeReasonSchema]);
export type Reason = Static<typeof ReasonSchema>;

export const FeedbackSurfaceSchema = Type.Union([Type.Literal('mobile'), Type.Literal('web'), Type.Literal('player'), Type.Literal('email')]);
export type FeedbackSurface = Static<typeof FeedbackSurfaceSchema>;

export const ChannelScopeSchema = Type.Union([Type.Literal('topic'), Type.Literal('global')]);
export type ChannelScope = Static<typeof ChannelScopeSchema>;

export const FeedbackSchema = Type.Object({
  id: Type.String(),
  userId: Type.String(),
  videoId: Type.String(),
  topicId: Type.Union([Type.String(), Type.Null()]),
  verdict: VerdictSchema,
  reasons: Type.Array(ReasonSchema),
  note: Type.Union([Type.String(), Type.Null()]),
  surface: FeedbackSurfaceSchema,
  watchedSeconds: Type.Union([Type.Number(), Type.Null()]),
  createdAt: Type.String(),
});
export type Feedback = Static<typeof FeedbackSchema>;

/** What a client sends. */
export const FeedbackInputSchema = Type.Object({
  videoId: Type.String({ minLength: 1, maxLength: 64 }),
  verdict: VerdictSchema,
  reasons: Type.Optional(Type.Array(ReasonSchema, { maxItems: 12 })),
  note: Type.Optional(Type.Union([Type.String({ maxLength: 2000 }), Type.Null()])),
  topicId: Type.Optional(Type.Union([Type.String({ maxLength: 64 }), Type.Null()])),
  surface: Type.Optional(FeedbackSurfaceSchema),
  watchedSeconds: Type.Optional(Type.Union([Type.Number({ minimum: 0 }), Type.Null()])),
  /** For "Not this channel": hide it in this topic only, or everywhere. Default: everywhere. */
  channelScope: Type.Optional(ChannelScopeSchema),
});
export type FeedbackInput = Static<typeof FeedbackInputSchema>;

/** Title patterns a user can learn to dislike. */
export const PatternKeySchema = Type.Union([
  Type.Literal('shorts'),
  Type.Literal('livestream'),
  Type.Literal('reaction_review'),
  Type.Literal('clickbait'),
  Type.Literal('too_basic'),
  Type.Literal('too_advanced'),
]);
export type PatternKey = Static<typeof PatternKeySchema>;

export const TasteRuleKindSchema = Type.Union([
  Type.Literal('channel'),
  Type.Literal('channel_block'),
  Type.Literal('seen'),
  Type.Literal('pattern'),
  Type.Literal('duration_cap'),
]);
export type TasteRuleKind = Static<typeof TasteRuleKindSchema>;
