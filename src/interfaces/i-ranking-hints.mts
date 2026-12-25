/** Learned preferences passed to the model so it can rank like the user would. */
export interface IRankingHints {
  /** Category names the user has used, most-liked first. */
  knownCategories: string[];
  /** Channel title -> preferred category (from the user's recategorize overrides). */
  channelCategoryHints: Record<string, string>;
  /** The user's learned taste for this search (from the topic profile), if any. */
  taste?: { wants: string[]; avoids: string[] };
}
