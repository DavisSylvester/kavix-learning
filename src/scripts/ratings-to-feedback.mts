import type { Verdict } from '../types/index.mjs';

/** Star rating to thumbs: 4-5 is a like, 1-2 a dislike, 3 carries no verdict. */
export function ratingToVerdict(rating: number): Verdict | null {
  if (rating >= 4) return 'up';
  if (rating <= 2) return 'down';
  return null;
}
