import type { IDigestNotifier, IJobDispatcher, IVideoExclusions, IYouTubeUserClient } from './index.mjs';
import type { VideosRepository } from '../repository/videos.repository.mjs';
import type { RunsRepository } from '../repository/runs.repository.mjs';
import type { PreferencesRepository } from '../repository/preferences.repository.mjs';
import type { TasteRepository } from '../repository/taste.repository.mjs';
import type { OverridesRepository } from '../repository/overrides.repository.mjs';
import type { OAuthTokensRepository } from '../repository/oauth-tokens.repository.mjs';
import type { RankingService } from '../ranking/ranking.service.mjs';
import type { DigestRenderer } from '../digest/digest-renderer.mjs';

/** Everything the subscription runner needs, supplied by the composition root. */
export interface ISubscriptionRunnerDeps {
  client: IYouTubeUserClient;
  tokens: OAuthTokensRepository;
  videos: VideosRepository;
  runs: RunsRepository;
  preferences: PreferencesRepository;
  /** Learned per-user taste. A subscription run follows the taste of the user whose subscriptions it reads. */
  taste: TasteRepository;
  /** Auth0 subject of the admin: only their runs go out by email and Telegram. Empty = everyone's do (development). */
  ownerSub: string;
  overrides: OverridesRepository;
  exclusions: IVideoExclusions;
  ranking: RankingService;
  renderer: DigestRenderer;
  notifiers: IDigestNotifier[];
  reportsDir: string;
  /** Where a user-started run executes (in-process or the worker Lambda). */
  dispatcher: IJobDispatcher;
  now?: () => Date;
}
