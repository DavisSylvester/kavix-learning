import type { IVideoSearch } from './i-video-search.mjs';
import type { RankingService } from '../ranking/ranking.service.mjs';
import type { VideosRepository } from '../repository/videos.repository.mjs';
import type { FeedbackRepository } from '../repository/feedback.repository.mjs';
import type { TasteRepository } from '../repository/taste.repository.mjs';
import type { BetterPicksRepository } from '../repository/better-picks.repository.mjs';
import type { QuotaLedgerRepository } from '../repository/quota-ledger.repository.mjs';
import type { QuotaGuard } from '../tuning/quota-guard.mjs';

/** Everything the refine step needs, supplied by the composition root. */
export interface IRefineDeps {
  search: IVideoSearch;
  ranking: RankingService;
  videos: VideosRepository;
  feedback: FeedbackRepository;
  taste: TasteRepository;
  picks: BetterPicksRepository;
  ledger: QuotaLedgerRepository;
  guard: QuotaGuard;
  picksPerRefine: number;
  now?: () => Date;
}
