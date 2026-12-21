import type { IRating } from './i-rating';

export interface IRatingsResponse {
  ratings: IRating[];
  averageRating: number;
  total: number;
}
