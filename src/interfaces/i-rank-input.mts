/** What a ranker needs to know about one video. */
export interface IRankInput {
  videoId: string;
  title: string;
  description: string;
  channelTitle: string | null;
  /** The user's search intent, e.g. "Aluminum extrusions — CNC router builds". Empty for subscriptions. */
  searchContext: string;
}
