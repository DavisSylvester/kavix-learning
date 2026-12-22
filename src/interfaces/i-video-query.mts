import type { VideoSource } from '../types/index.mjs';

/** Filters and paging for a video list query. */
export interface IVideoQuery {
  page: number;
  pageSize: number;
  /** YYYY-MM-DD: only videos first seen on this (UTC) day. */
  firstSeenOn: string | null;
  englishOnly: boolean;
  isShort: boolean | null;
  /** Restrict to these ids (e.g. a topic's videos). Null = no restriction. */
  videoIds: string[] | null;
  source: VideoSource | null;
  category: string | null;
  publishedAfter: Date | null;
  excludeVideoIds: string[];
  excludeChannelIds: string[];
}
