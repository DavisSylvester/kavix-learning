import { MongoMemoryServer } from 'mongodb-memory-server';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type CryptoKey } from 'jose';
import { loadEnv } from '../config/env.mjs';
import { MongoDatabase } from '../repository/mongo.mjs';
import { buildContainer, type Container, type ContainerOverrides } from '../container.mjs';
import { createApp } from '../api/app.mjs';
import { JwksTokenVerifier, claimKey } from '../auth/jwks-token-verifier.mjs';
import type { IAuth0Admin, IDigestNotifier, IFoundVideo, IGoogleOAuth, IRankInput, ISearchOptions, ISubscription, ITopicTuner, ITunerInput, IVideoRanker, IVideoSearch, IYouTubeUserClient } from '../interfaces/index.mjs';
import type { RankerName, RankResult, TuningResult } from '../types/index.mjs';

export const ISSUER: string = 'https://test-tenant.example/';
export const AUDIENCE: string = 'https://api.youtube-digest.local';

/** A real RS256 key pair and a verifier that trusts it, so auth is tested with real JWT checks. */
export async function makeAuth(): Promise<{ verifier: JwksTokenVerifier; token: (sub?: string, opts?: { audience?: string; expiresIn?: string; email?: string }) => Promise<string> }> {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test-key', alg: 'RS256' };
  const verifier = new JwksTokenVerifier(createLocalJWKSet({ keys: [jwk] }), ISSUER, AUDIENCE);
  const token = async (sub: string = 'auth0|tester', opts: { audience?: string; expiresIn?: string; email?: string } = {}): Promise<string> =>
    new SignJWT({ [claimKey('email')]: opts.email ?? 'tester@example.test' })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setIssuer(ISSUER)
      .setAudience(opts.audience ?? AUDIENCE)
      .setSubject(sub)
      .setIssuedAt()
      .setExpirationTime(opts.expiresIn ?? '5m')
      .sign(privateKey as CryptoKey);
  return { verifier, token };
}

/** YouTube search stand-in: returns whatever the test put in `videos`, filtered by publishedAfter like the real client. */
export class FakeSearch implements IVideoSearch {

  public videos: IFoundVideo[] = [];
  public calls: { queryText: string; publishedAfter: Date; maxPages: number }[] = [];

  public async search(queryText: string, publishedAfter: Date, options: ISearchOptions = {}): Promise<IFoundVideo[]> {
    this.calls.push({ queryText, publishedAfter, maxPages: options.maxPages ?? 2 });
    return this.videos
      .filter((v) => new Date(v.publishedAt).getTime() >= publishedAfter.getTime())
      .map((v) => ({ ...v, queryText }));
  }
}

/** Ranker stand-in. `mode` decides what happens on each call. */
export class FakeRanker implements IVideoRanker {

  public calls: number = 0;
  public available: boolean = true;
  public failWith: Error | null = null;

  public constructor(public readonly name: RankerName, private readonly score: number = 7) {}

  public async isAvailable(): Promise<boolean> {
    return this.available;
  }

  public async rankBatch(inputs: IRankInput[]): Promise<RankResult[]> {
    this.calls++;
    if (this.failWith) throw this.failWith;
    return inputs.map((i) => ({
      videoId: i.videoId,
      isEnglish: true,
      relevanceScore: this.score,
      summary: `Summary of ${i.title}`,
      reason: `Scored by ${this.name}`,
      tags: ['test'],
      parentCategory: 'Making',
      subCategory: 'Extrusion',
    }));
  }
}

/** The user's YouTube account stand-in. Records every write so tests can check what would have happened. */
export class FakeYouTubeClient implements IYouTubeUserClient {

  public subscriptions: ISubscription[] = [];
  public uploads: IFoundVideo[] = [];
  public unsubscribed: string[] = [];
  public playlists: { id: string; title: string; videoIds: string[] }[] = [];
  public failAddFor: Set<string> = new Set();

  public async listSubscriptions(_userId: string): Promise<ISubscription[]> {
    return this.subscriptions;
  }

  public async listUploads(_userId: string, _subs: ISubscription[], since: Date): Promise<IFoundVideo[]> {
    return this.uploads.filter((v) => new Date(v.publishedAt).getTime() >= since.getTime());
  }

  public async unsubscribe(_userId: string, channelId: string): Promise<boolean> {
    if (!this.subscriptions.some((s) => s.channelId === channelId)) return false;
    this.unsubscribed.push(channelId);
    return true;
  }

  public async createPlaylist(_userId: string, title: string): Promise<{ playlistId: string }> {
    const id = `PL${this.playlists.length + 1}`;
    this.playlists.push({ id, title, videoIds: [] });
    return { playlistId: id };
  }

  public async addToPlaylist(_userId: string, playlistId: string, videoId: string): Promise<void> {
    if (this.failAddFor.has(videoId)) throw new Error('quota');
    this.playlists.find((p) => p.id === playlistId)?.videoIds.push(videoId);
  }
}

/** Google OAuth stand-in: the "code" decides the outcome. */
export class FakeGoogleOAuth implements IGoogleOAuth {

  public buildAuthUrl(state: string): string {
    return `https://accounts.example/auth?state=${encodeURIComponent(state)}`;
  }

  public async exchangeCode(code: string): Promise<{ refreshToken: string | null; scope: string }> {
    if (code === 'boom') throw new Error('invalid_grant');
    return { refreshToken: code === 'no-refresh' ? null : `refresh-${code}`, scope: 'https://www.googleapis.com/auth/youtube' };
  }
}

/** Topic tuner stand-in: returns `result` (or null) and records every input. */
export class FakeTuner implements ITopicTuner {

  public inputs: ITunerInput[] = [];
  public result: TuningResult | null = {
    wants: ['Hands-on builds'],
    avoids: ['Beginner overviews'],
    refinedQuery: 'aluminum extrusion cnc build -review',
    suggestions: [],
  };

  public async tune(input: ITunerInput): Promise<TuningResult | null> {
    this.inputs.push(input);
    return this.result;
  }
}

/** Auth0 Management API stand-in: records users, tickets and blocks. `enabled = false` = no M2M client configured. */
export class FakeAuth0Admin implements IAuth0Admin {

  public enabled: boolean = true;
  public users: Map<string, string> = new Map();
  public blocked: Map<string, boolean> = new Map();
  public tickets: string[] = [];

  public async createPasswordUser(email: string): Promise<string> {
    const existing = this.users.get(email);
    if (existing) return existing;
    const id = `auth0|created-${this.users.size + 1}`;
    this.users.set(email, id);
    return id;
  }

  public async passwordTicket(userId: string, resultUrl: string): Promise<string> {
    const url = `https://auth.example/lo/reset?ticket=${encodeURIComponent(userId)}&next=${encodeURIComponent(resultUrl)}`;
    this.tickets.push(url);
    return url;
  }

  public async userIdsByEmail(email: string): Promise<string[]> {
    const id = this.users.get(email);
    return id ? [id] : [];
  }

  public async setBlocked(userId: string, blocked: boolean): Promise<void> {
    this.blocked.set(userId, blocked);
  }
}

/** Collects what would have been sent (email, Telegram). */
export class RecordingNotifier implements IDigestNotifier {

  public readonly channel: string = 'recording';
  public sent: { subject: string; text: string }[] = [];

  public async send(subject: string, _html: string, plainText: string): Promise<void> {
    this.sent.push({ subject, text: plainText });
  }
}

export function foundVideo(id: string, daysOld: number, title: string = `Video ${id}`): IFoundVideo {
  return {
    videoId: id,
    title,
    description: `Description for ${title}`,
    channelId: `chan-${id}`,
    channelTitle: `Channel ${id}`,
    publishedAt: new Date(Date.now() - daysOld * 24 * 3600 * 1000).toISOString(),
    thumbnailUrl: null,
    url: `https://www.youtube.com/watch?v=${id}`,
    queryText: '',
    isShort: false,
    defaultLanguage: 'en',
  };
}

/** Puts videos in a user's feed, as if one of their own runs had found them (each user sees only their runs' videos). */
export async function giveFeed(h: { container: Container }, sub: string, videoIds: string[], topicId: string | null = null): Promise<void> {
  for (const id of videoIds) await h.container.repos.runs.attachVideo(`seed-${sub}`, sub, topicId, id, '');
}

export type TestHarness = {
  container: Container;
  app: ReturnType<typeof createApp>;
  base: string;
  token: (sub?: string, opts?: { audience?: string; expiresIn?: string; email?: string }) => Promise<string>;
  search: FakeSearch;
  local: FakeRanker;
  claude: FakeRanker;
  youtube: FakeYouTubeClient;
  notifier: RecordingNotifier;
  call: (method: string, path: string, body?: unknown, sub?: string) => Promise<Response>;
  /** Like `call`, with the email claim set (the access check matches invites by email). */
  callAs: (sub: string, email: string, method: string, path: string, body?: unknown) => Promise<Response>;
  stop: () => Promise<void>;
};

/** Starts an in-memory MongoDB, a container with fakes, and the HTTP app on a random port. */
export async function startHarness(overrides: ContainerOverrides = {}, envExtra: Record<string, string> = {}): Promise<TestHarness> {
  const mongod = await MongoMemoryServer.create();
  const env = loadEnv({ NODE_ENV: 'test', MONGO_URI: mongod.getUri(), MONGO_DB: 'test', RATING_LINK_SECRET: 'test-secret-0123456789abcdef', ...envExtra }); // gitleaks:allow (test fixture, not a real secret)
  const mongo = new MongoDatabase(env.MONGO_URI, env.MONGO_DB);
  await mongo.connect();
  const { verifier, token } = await makeAuth();
  const search = new FakeSearch();
  const local = new FakeRanker('local', 8);
  const claude = new FakeRanker('claude', 6);
  const youtube = new FakeYouTubeClient();
  const notifier = new RecordingNotifier();
  const container = buildContainer(env, {
    mongo, verifier, search, localRanker: local, fallbackRanker: claude, notifiers: [notifier], youtubeClient: youtube, googleOAuth: new FakeGoogleOAuth(), tuner: null, ...overrides,
  });
  const app = createApp(container).listen(0);
  const base = `http://localhost:${app.server?.port ?? 0}`;
  const call = async (method: string, path: string, body?: unknown, sub?: string): Promise<Response> =>
    fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${await token(sub)}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  const callAs = async (sub: string, email: string, method: string, path: string, body?: unknown): Promise<Response> =>
    fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${await token(sub, { email })}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  return {
    container, app, base, token, search, local, claude, youtube, notifier, call, callAs,
    stop: async (): Promise<void> => {
      await app.stop(true);
      await mongo.close();
      await mongod.stop();
    },
  };
}

/** Polls until the run is no longer `running`. */
export async function waitForRun(h: TestHarness, runId: string, timeoutMs: number = 10000, sub?: string): Promise<Record<string, unknown>> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const run = (await (await h.call('GET', `/v1/runs/${runId}`, undefined, sub)).json()) as Record<string, unknown>;
    if (run['status'] !== 'running') return run;
    await Bun.sleep(50);
  }
  throw new Error(`run ${runId} still running after ${timeoutMs}ms`);
}
