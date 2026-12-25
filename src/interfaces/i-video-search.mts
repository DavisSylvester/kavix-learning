import type { IFoundVideo } from './i-found-video.mjs';
import type { ISearchOptions } from './i-search-options.mjs';

/** Searches YouTube for videos matching a query, published on or after a date. */
export interface IVideoSearch {
  search(queryText: string, publishedAfter: Date, options?: ISearchOptions): Promise<IFoundVideo[]>;
}
