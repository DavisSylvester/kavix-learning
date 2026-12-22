/** The ranker's server could not be reached or cannot serve the model (connection refused, timeout, 5xx, missing model). */
export class RankerUnavailableError extends Error {

  public constructor(public readonly ranker: string, message: string, public override readonly cause?: unknown) {
    super(`${ranker} unavailable: ${message}`);
    this.name = 'RankerUnavailableError';
  }
}
