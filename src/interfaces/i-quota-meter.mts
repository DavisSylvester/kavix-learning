/** Records YouTube Data API units as they are spent. */
export interface IQuotaMeter {
  record(units: number): Promise<void>;
}
