import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { logger } from '../config/logger.mjs';

/**
 * Saves a rendered digest as `<reportsDir>/<YYYY-MM-DD>/<fileName>` and returns its path.
 * The HTML copy is a convenience: if it can't be written (read-only or missing directory, as in a
 * container), the failure is logged and null is returned so the run itself still succeeds.
 */
export async function saveDigestReport(reportsDir: string, fileName: string, html: string, now: Date = new Date()): Promise<string | null> {
  const path: string = join(reportsDir, now.toISOString().slice(0, 10), fileName);
  try {
    await mkdir(dirname(path), { recursive: true });
    await Bun.write(path, html);
    return path;
  } catch (err: unknown) {
    logger.warn('Could not save the digest HTML report; continuing without it', { path, err: err instanceof Error ? err.message : String(err) });
    return null;
  }
}
