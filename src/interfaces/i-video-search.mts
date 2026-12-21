import type { IFoundVideo } from './i-found-video.mjs';

/** Searches YouTube for videos matching a query, published on or after a date. */
export interface IVideoSearch {
  search(queryText: string, publishedAfter: Date): Promise<IFoundVideo[]>;
}
