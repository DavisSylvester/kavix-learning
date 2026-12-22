/** Pure helpers for the yt-sub-digest import (kept apart from the script so they can be unit-tested). */

/** yt-sub-digest rates 1-4 (default 2.5); preferences here run from -1 to 1. */
export function ratingToScore(avgRating: number): number {
  return Math.max(-1, Math.min(1, (avgRating - 2.5) / 1.5));
}

/** "Sports > MMA/Boxing" -> parent + sub. */
export function splitCategory(category: string): { parentCategory: string; subCategory: string | null } {
  const [parent, ...rest] = category.split(' > ');
  const sub = rest.join(' > ').trim();
  return { parentCategory: (parent ?? category).trim(), subCategory: sub.length > 0 ? sub : null };
}

/** SQLite stores "YYYY-MM-DD HH:MM:SS" in UTC; the JSON files use ISO strings. */
export function parseLegacyDate(value: string | null | undefined, fallback: Date): Date {
  if (!value) return fallback;
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? `${value.replace(' ', 'T')}Z` : value;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? fallback : d;
}
