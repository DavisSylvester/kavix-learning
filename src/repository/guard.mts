import { logger } from '../config/logger.mjs';
import { RepositoryError } from '../errors/index.mjs';

/** Runs a data-access call; logs and wraps any driver error in a RepositoryError. */
export async function guard<T>(operation: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err: unknown) {
    logger.error('Repository error', { operation, err: err instanceof Error ? err.message : String(err) });
    throw new RepositoryError(operation, err);
  }
}
