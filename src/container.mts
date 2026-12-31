import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { LambdaClient } from '@aws-sdk/client-lambda';
import { Resend } from 'resend';
import type { AppEnv } from './config/env.mjs';
import type { IAuth0Admin, IDigestNotifier, IGoogleOAuth, IJobDispatcher, IPushSender, ITokenVerifier, ITopicTuner, IVideoRanker, IVideoSearch, IYouTubeUserClient } from './interfaces/index.mjs';
import { MongoDatabase } from './repository/mongo.mjs';
import { TopicsRepository } from './repository/topics.repository.mjs';
import { VideosRepository } from './repository/videos.repository.mjs';
import { RunsRepository } from './repository/runs.repository.mjs';
import { RatingsRepository } from './repository/ratings.repository.mjs';
import { QueueRepository } from './repository/queue.repository.mjs';
import { PreferencesRepository } from './repository/preferences.repository.mjs';
import { BlocksRepository } from './repository/blocks.repository.mjs';
import { OverridesRepository } from './repository/overrides.repository.mjs';
import { OAuthTokensRepository } from './repository/oauth-tokens.repository.mjs';
import { FeedbackRepository } from './repository/feedback.repository.mjs';
import { TasteRepository } from './repository/taste.repository.mjs';
import { FeedbackService } from './services/feedback.service.mjs';
import { TopicProfilesRepository } from './repository/topic-profiles.repository.mjs';
import { ClaudeTopicTuner } from './tuning/claude-topic-tuner.mjs';
import { TuningService } from './tuning/tuning.service.mjs';
import { TuningPanelService } from './services/tuning-panel.service.mjs';
import { QuotaLedgerRepository } from './repository/quota-ledger.repository.mjs';
import { BetterPicksRepository } from './repository/better-picks.repository.mjs';
import { QuotaGuard } from './tuning/quota-guard.mjs';
import { RefineService } from './tuning/refine.service.mjs';
import { QuerySuggestionsRepository } from './repository/query-suggestions.repository.mjs';
import { SuggestionsService } from './tuning/suggestions.service.mjs';
import { WeeklySummaryService } from './digest/weekly-summary.service.mjs';
import { DevicesRepository } from './repository/devices.repository.mjs';
import { FcmPushSender } from './push/fcm-push-sender.mjs';
import { PushService } from './push/push.service.mjs';
import { LocalAiRanker } from './ranking/local-ai.ranker.mjs';
import { ClaudeRanker } from './ranking/claude.ranker.mjs';
import { RankingService } from './ranking/ranking.service.mjs';
import { YouTubeSearchClient } from './youtube/youtube-search.client.mjs';
import { RatingLinkSigner } from './digest/rating-links.mjs';
import { DigestRenderer } from './digest/digest-renderer.mjs';
import { EmailNotifier } from './notify/email.notifier.mjs';
import { TelegramNotifier } from './notify/telegram.notifier.mjs';
import { YouTubeUserClient } from './youtube/youtube-user.client.mjs';
import { GoogleOAuth } from './auth/google-oauth.mjs';
import { OAuthStateSigner } from './auth/oauth-state-signer.mjs';
import { SubscriptionRunnerService } from './jobs/subscription-runner.service.mjs';
import { BlocksService } from './services/blocks.service.mjs';
import { DigestService } from './services/digest.service.mjs';
import { YouTubeAccountService } from './services/youtube-account.service.mjs';
import { TopicRunnerService } from './jobs/topic-runner.service.mjs';
import { InProcessJobDispatcher } from './jobs/in-process-dispatcher.mjs';
import { LambdaJobDispatcher } from './jobs/lambda-dispatcher.mjs';
import { AwsLambdaInvoker } from './jobs/aws-lambda-invoker.mjs';
import { JobWorker } from './jobs/job-worker.mjs';
import { runDailyDigest } from './jobs/daily-digest.job.mjs';
import { TopicsService } from './services/topics.service.mjs';
import { VideosService } from './services/videos.service.mjs';
import { RunsService } from './services/runs.service.mjs';
import { RatingsService } from './services/ratings.service.mjs';
import { StatsService } from './services/stats.service.mjs';
import { QueueService } from './services/queue.service.mjs';
import { JwksTokenVerifier } from './auth/jwks-token-verifier.mjs';
import { AccessGatedVerifier } from './auth/access-gated-verifier.mjs';
import { Auth0ManagementClient } from './auth/auth0-management.client.mjs';
import { InvitesRepository } from './repository/invites.repository.mjs';
import { AccessRequestsRepository } from './repository/access-requests.repository.mjs';
import { AccessService } from './services/access.service.mjs';
import { InvitesService } from './services/invites.service.mjs';

export type Repositories = {
  topics: TopicsRepository;
  videos: VideosRepository;
  runs: RunsRepository;
  ratings: RatingsRepository;
  queue: QueueRepository;
  preferences: PreferencesRepository;
  blocks: BlocksRepository;
  overrides: OverridesRepository;
  oauthTokens: OAuthTokensRepository;
  feedback: FeedbackRepository;
  taste: TasteRepository;
  topicProfiles: TopicProfilesRepository;
  quotaLedger: QuotaLedgerRepository;
  betterPicks: BetterPicksRepository;
  querySuggestions: QuerySuggestionsRepository;
  devices: DevicesRepository;
  invites: InvitesRepository;
  accessRequests: AccessRequestsRepository;
};

export type Container = {
  env: AppEnv;
  mongo: MongoDatabase;
  repos: Repositories;
  verifier: ITokenVerifier;
  ranking: RankingService;
  renderer: DigestRenderer;
  links: RatingLinkSigner;
  notifiers: IDigestNotifier[];
  runner: TopicRunnerService;
  subscriptionRunner: SubscriptionRunnerService;
  dispatcher: IJobDispatcher;
  worker: JobWorker;
  topics: TopicsService;
  videos: VideosService;
  runs: RunsService;
  ratings: RatingsService;
  feedback: FeedbackService;
  tuning: TuningService;
  tuningPanel: TuningPanelService;
  suggestions: SuggestionsService;
  weekly: WeeklySummaryService;
  push: PushService;
  stats: StatsService;
  queue: QueueService;
  blocks: BlocksService;
  digest: DigestService;
  account: YouTubeAccountService;
  access: AccessService;
  invites: InvitesService;
  auth0Admin: IAuth0Admin;
};

/** Optional replacements, used by tests (no network, no real Auth0/YouTube/AI). */
export type ContainerOverrides = {
  mongo?: MongoDatabase;
  verifier?: ITokenVerifier;
  search?: IVideoSearch;
  localRanker?: IVideoRanker;
  fallbackRanker?: IVideoRanker | null;
  notifiers?: IDigestNotifier[];
  youtubeClient?: IYouTubeUserClient;
  googleOAuth?: IGoogleOAuth;
  reportsDir?: string;
  dispatcher?: IJobDispatcher;
  /** Null = tuning off. */
  tuner?: ITopicTuner | null;
  sleep?: (ms: number) => Promise<void>;
  pushSender?: IPushSender;
  auth0Admin?: IAuth0Admin;
};

/** Composition root: the one place that constructs things. Everything else receives its dependencies. */
export function buildContainer(env: AppEnv, overrides: ContainerOverrides = {}): Container {
  const mongo = overrides.mongo ?? new MongoDatabase(env.MONGO_URI, env.MONGO_DB);
  const repos: Repositories = {
    topics: new TopicsRepository(mongo),
    videos: new VideosRepository(mongo),
    runs: new RunsRepository(mongo),
    ratings: new RatingsRepository(mongo),
    queue: new QueueRepository(mongo),
    preferences: new PreferencesRepository(mongo),
    blocks: new BlocksRepository(mongo),
    overrides: new OverridesRepository(mongo),
    oauthTokens: new OAuthTokensRepository(mongo),
    feedback: new FeedbackRepository(mongo),
    taste: new TasteRepository(mongo),
    topicProfiles: new TopicProfilesRepository(mongo),
    quotaLedger: new QuotaLedgerRepository(mongo),
    betterPicks: new BetterPicksRepository(mongo),
    querySuggestions: new QuerySuggestionsRepository(mongo),
    devices: new DevicesRepository(mongo),
    invites: new InvitesRepository(mongo),
    accessRequests: new AccessRequestsRepository(mongo),
  };

  const ownerSubs: string[] = env.OWNER_SUB.split(',').map((s) => s.trim()).filter((s) => s.length > 0);
  const access = new AccessService(repos.invites, ownerSubs, repos.accessRequests);
  const ownerSub: string = access.ownerSub;
  // Every route sees the user through the access check: revoked invites are refused, owner aliases become the owner.
  const verifier = new AccessGatedVerifier(overrides.verifier ?? JwksTokenVerifier.forAuth0(env.AUTH0_DOMAIN, env.AUTH0_AUDIENCE), access);
  const auth0Admin: IAuth0Admin = overrides.auth0Admin ?? new Auth0ManagementClient(env.AUTH0_DOMAIN, env.AUTH0_MGMT_CLIENT_ID, env.AUTH0_MGMT_CLIENT_SECRET, env.AUTH0_DB_CONNECTION);
  const localRanker = overrides.localRanker ?? new LocalAiRanker({ baseUrl: env.LOCAL_AI_BASE_URL, model: env.LOCAL_AI_MODEL, timeoutMs: env.LOCAL_AI_TIMEOUT_MS });
  const fallbackRanker = overrides.fallbackRanker !== undefined
    ? overrides.fallbackRanker
    : env.RANKER_FALLBACK === 'claude' ? new ClaudeRanker(new Anthropic(), env.CLAUDE_MODEL) : null;
  const ranking = new RankingService(localRanker, fallbackRanker);

  const links = new RatingLinkSigner(env.RATING_LINK_SECRET, env.APP_BASE_URL);
  const renderer = new DigestRenderer(links, env.WEB_BASE_URL);
  const notifiers: IDigestNotifier[] = overrides.notifiers ?? [];
  if (!overrides.notifiers && env.RESEND_API_KEY && env.EMAIL_FROM && env.EMAIL_TO) {
    notifiers.push(new EmailNotifier(new Resend(env.RESEND_API_KEY), env.EMAIL_FROM, env.EMAIL_TO));
  }

  if (!overrides.notifiers && env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    notifiers.push(new TelegramNotifier(env.TELEGRAM_BOT_TOKEN, env.TELEGRAM_CHAT_ID));
  }

  const reportsDir: string = overrides.reportsDir ?? (env.REPORTS_DIR || join(import.meta.dir, '..', 'reports'));
  const dispatcher: IJobDispatcher = overrides.dispatcher ?? (env.WORKER_FUNCTION_NAME
    ? new LambdaJobDispatcher(new AwsLambdaInvoker(new LambdaClient({})), env.WORKER_FUNCTION_NAME)
    : new InProcessJobDispatcher());
  const youtubeClient = overrides.youtubeClient ?? new YouTubeUserClient(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_REDIRECT_URI, repos.oauthTokens);
  const googleOAuth = overrides.googleOAuth ?? new GoogleOAuth(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_REDIRECT_URI);
  const signer = new OAuthStateSigner(env.RATING_LINK_SECRET || randomBytes(32).toString('hex'));

  const search: IVideoSearch = overrides.search ?? new YouTubeSearchClient(env.YOUTUBE_API_KEY, repos.quotaLedger);
  const runner = new TopicRunnerService({
    topics: repos.topics,
    videos: repos.videos,
    runs: repos.runs,
    preferences: repos.preferences,
    taste: repos.taste,
    profiles: repos.topicProfiles,
    ownerSub,
    search,
    ranking,
    renderer,
    notifiers,
    reportsDir,
    dispatcher,
  });
  const subscriptionRunner = new SubscriptionRunnerService({
    client: youtubeClient,
    tokens: repos.oauthTokens,
    videos: repos.videos,
    runs: repos.runs,
    preferences: repos.preferences,
    taste: repos.taste,
    ownerSub,
    overrides: repos.overrides,
    exclusions: repos.blocks,
    ranking,
    renderer,
    notifiers,
    reportsDir,
    dispatcher,
  });
  const runsService = new RunsService(repos.runs, repos.videos);
  const tuner: ITopicTuner | null = overrides.tuner !== undefined
    ? overrides.tuner
    : env.RANKER_FALLBACK === 'none' ? null : new ClaudeTopicTuner(new Anthropic(), env.CLAUDE_MODEL);
  const tuning = new TuningService({
    profiles: repos.topicProfiles,
    feedback: repos.feedback,
    videos: repos.videos,
    topics: repos.topics,
    tuner,
    dispatcher,
    debounceMs: env.TUNE_DEBOUNCE_MS,
    ...(overrides.sleep ? { sleep: overrides.sleep } : {}),
  });
  const quotaGuard = new QuotaGuard(repos.quotaLedger, repos.topics, env.REFINE_DAILY_CAP, env.YOUTUBE_DAILY_QUOTA);
  const refine = new RefineService({
    search,
    ranking,
    videos: repos.videos,
    feedback: repos.feedback,
    taste: repos.taste,
    picks: repos.betterPicks,
    ledger: repos.quotaLedger,
    guard: quotaGuard,
    picksPerRefine: env.BETTER_PICKS_PER_REFINE,
  });
  const topicsService = new TopicsService(repos.topics, repos.runs, repos.ratings, repos.preferences, runner, repos.topicProfiles, repos.betterPicks, repos.querySuggestions);
  const suggestions = new SuggestionsService(repos.querySuggestions, repos.topics, topicsService);
  const push = new PushService(overrides.pushSender ?? new FcmPushSender(env.FCM_SERVICE_ACCOUNT_JSON), repos.devices);
  tuning.onTuned(async (userId, topic, result, recent): Promise<void> => {
    const added = await suggestions.record(userId, topic, result, recent);
    if (added > 0) await push.newSuggestions(topic.ownerId, topic.id, topic.name, added);
  });
  tuning.onTuned(async (userId, topic, result, recent): Promise<void> => {
    await refine.refine(userId, topic, result, recent);
  });
  const feedback = new FeedbackService(repos.feedback, repos.taste, repos.videos, repos.preferences, repos.runs, repos.topics);
  feedback.onFeedback(async (f): Promise<Record<string, unknown>> => {
    if (!f.topicId) return {};
    const bumped = await tuning.schedule(f.userId, f.topicId, f.verdict === 'down', f.reasons.includes('no_match'));
    return { tunePrompt: f.verdict === 'down' && bumped.dislikesSinceReview >= env.TUNE_PROMPT_AFTER };
  });
  const weekly = new WeeklySummaryService({
    feedback: repos.feedback,
    topics: repos.topics,
    profiles: repos.topicProfiles,
    suggestions: repos.querySuggestions,
    picks: repos.betterPicks,
    notifiers,
    ownerSub,
    webBaseUrl: env.WEB_BASE_URL,
  });
  const worker = new JobWorker(runner, subscriptionRunner, async (): Promise<void> => runDailyDigest({ repos, runner, subscriptionRunner }), tuning, weekly);

  return {
    env,
    mongo,
    repos,
    verifier,
    ranking,
    renderer,
    links,
    notifiers,
    runner,
    subscriptionRunner,
    dispatcher,
    worker,
    topics: topicsService,
    videos: new VideosService(repos.videos, repos.runs, repos.ratings, repos.queue, repos.blocks, repos.overrides, repos.feedback, repos.taste, repos.topics),
    runs: runsService,
    ratings: new RatingsService(repos.ratings, repos.videos),
    feedback,
    tuning,
    tuningPanel: new TuningPanelService(repos.topics, repos.topicProfiles, tuning, repos.betterPicks, repos.videos, repos.feedback, quotaGuard, suggestions, env.TUNE_PROMPT_AFTER),
    suggestions,
    weekly,
    push,
    stats: new StatsService(repos.topics, repos.ratings, repos.runs),
    queue: new QueueService(repos.queue, repos.videos),
    blocks: new BlocksService(repos.blocks),
    digest: new DigestService(repos.runs, runsService, repos.blocks, repos.taste),
    account: new YouTubeAccountService(repos.oauthTokens, googleOAuth, youtubeClient, signer, repos.runs, repos.queue),
    access,
    invites: new InvitesService(repos.invites, auth0Admin, access, repos.accessRequests, `${env.WEB_BASE_URL.replace(/\/$/, '')}/login`),
    auth0Admin,
  };
}
