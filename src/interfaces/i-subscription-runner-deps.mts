import type { IDigestNotifier, IJobDispatcher, IVideoExclusions, IYouTubeUserClient } from './index.mjs';
import type { VideosRepository } from '../repository/videos.repository.mjs';
import type { RunsRepository } from '../repository/runs.repository.mjs';
import type { PreferencesRepository } from '../repository/preferences.repository.mjs';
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
