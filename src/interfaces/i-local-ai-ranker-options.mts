/** Connection settings for the local AI server. */
export interface ILocalAiRankerOptions {
  baseUrl: string;
  /** Empty = first model the server lists. */
  model: string;
  timeoutMs: number;
  fetchFn?: typeof fetch;
}
