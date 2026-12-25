import type { IDigestNotifier, IJobDispatcher, IVideoSearch } from './index.mjs';
import type { TopicsRepository } from '../repository/topics.repository.mjs';
import type { VideosRepository } from '../repository/videos.repository.mjs';
import type { RunsRepository } from '../repository/runs.repository.mjs';
import type { PreferencesRepository } from '../repository/preferences.repository.mjs';
import type { TasteRepository } from '../repository/taste.repository.mjs';
import type { TopicProfilesRepository } from '../repository/topic-profiles.repository.mjs';
import type { RankingService } from '../ranking/ranking.service.mjs';
import type { DigestRenderer } from '../digest/digest-renderer.mjs';

/** Everything the topic runner needs, supplied by the composition root. */
export interface ITopicRunnerDeps {
  topics: TopicsRepository;
  videos: VideosRepository;
  runs: RunsRepository;
  preferences: PreferencesRepository;
  /** Learned per-user taste. The shared runs (and the digest email) follow the owner's taste. */
  taste: TasteRepository;
  /** Taste profiles; the owner's profile for the topic goes into the ranker prompt. */
  profiles: TopicProfilesRepository;
  /** Auth0 subject of the owner; empty = no taste applied. */
  ownerSub: string;
  search: IVideoSearch;
  ranking: RankingService;
  renderer: DigestRenderer;
  notifiers: IDigestNotifier[];
  reportsDir: string;
  /** Where a user-started run executes (in-process or the worker Lambda). */
  dispatcher: IJobDispatcher;
  now?: () => Date;
}
