/** Inputs to the cheap keyword/recency score used to shortlist videos before the model ranks them. */
export interface IRuleInput {
  title: string;
  description: string;
  publishedAt: string;
  queryText: string;
  /** Learned channel preference, -1..1. */
  channelPreference: number;
  /** Learned keyword preference, -1..1. */
  keywordPreference: number;
}
