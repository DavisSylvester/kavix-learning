/** A data-access failure. Repositories log the cause and throw this instead. */
export class RepositoryError extends Error {

  public constructor(
    public readonly operation: string,
    public override readonly cause: unknown,
  ) {
    super(`Repository operation failed: ${operation}`);
    this.name = 'RepositoryError';
  }
}
