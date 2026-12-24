import { Type, type Static } from '@sinclair/typebox';

/** Background work the API hands to the worker (in-process locally, a Lambda function in AWS). */
export const TopicJobSchema = Type.Object({
  type: Type.Literal('topic'),
  runId: Type.String({ minLength: 1 }),
  topicId: Type.String({ minLength: 1 }),
  publishedAfter: Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}T' }),
});

export const SubscriptionJobSchema = Type.Object({
  type: Type.Literal('subscription'),
  runId: Type.String({ minLength: 1 }),
  publishedAfter: Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}T' }),
});

/** The scheduled 05:00 digest (EventBridge Scheduler sends this). */
export const DailyJobSchema = Type.Object({
  type: Type.Literal('daily'),
});

export const JobSchema = Type.Union([TopicJobSchema, SubscriptionJobSchema, DailyJobSchema]);

export type TopicJob = Static<typeof TopicJobSchema>;
export type SubscriptionJob = Static<typeof SubscriptionJobSchema>;
export type DailyJob = Static<typeof DailyJobSchema>;
export type Job = Static<typeof JobSchema>;
