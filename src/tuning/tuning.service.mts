import type { Feedback, Topic, TuningResult } from '../types/index.mjs';
import type { ITunerInput, ITuningDeps } from '../interfaces/index.mjs';
import { logger } from '../config/logger.mjs';

const RECENT_FEEDBACK: number = 30;

/** Runs after the tuner answers (later phases: refined search, query suggestions). */
export type TunedHook = (userId: string, topic: Topic, result: TuningResult, recent: Feedback[]) => Promise<void>;
/**
 * Debounced tuning: each verdict on a topic video bumps that user's topic generation and schedules a
 * tune for `debounceMs` later. When it fires, it runs only if no newer verdict came in, so a quick
 * run of dislikes costs one Claude call (and, from phase 3, one search).
 */
export class TuningService {

  private readonly hooks: TunedHook[] = [];

  public constructor(private readonly deps: ITuningDeps) {}

  public onTuned(hook: TunedHook): void {
    this.hooks.push(hook);
  }

  /** `urgent` (a "Doesn't match criteria" verdict) tunes at once instead of after the debounce. */
  public async schedule(userId: string, topicId: string, isDislike: boolean, urgent: boolean = false): Promise<{ generation: number; dislikesSinceReview: number }> {
    const now = this.now();
    const bumped = await this.deps.profiles.bump(userId, topicId, new Date(now.getTime() + (urgent ? 0 : this.deps.debounceMs)), isDislike);
    if (!this.deps.tuner) return bumped;
    try {
      await this.deps.dispatcher.dispatch(
        { type: 'tune', userId, topicId, generation: bumped.generation },
        async (): Promise<void> => {
          await this.runDue(userId, topicId, bumped.generation);
        },
      );
    } catch (err: unknown) {
      logger.error('Could not schedule topic tuning', { topicId, err: err instanceof Error ? err.message : String(err) });
    }
    return bumped;
  }

  /** The worker side: waits until due, then tunes if this is still the newest verdict. */
  public async runDue(userId: string, topicId: string, generation: number): Promise<'tuned' | 'superseded' | 'skipped'> {
    const first = await this.deps.profiles.state(userId, topicId);
    if (!first || first.generation !== generation) return 'superseded';
    const wait = (first.dueAt?.getTime() ?? 0) - this.now().getTime();
    if (wait > 0) await (this.deps.sleep ?? Bun.sleep)(wait);
    const again = await this.deps.profiles.state(userId, topicId);
    if (!again || again.generation !== generation) return 'superseded';
    return (await this.tuneNow(userId, topicId)) ? 'tuned' : 'skipped';
  }

  /** Asks the tuner now, saves the profile and runs the hooks. Errors are logged, never thrown. */
  public async tuneNow(userId: string, topicId: string): Promise<TuningResult | null> {
    if (!this.deps.tuner) return null;
    try {
      const topic = await this.deps.topics.findById(topicId);
      if (!topic) return null;
      const recent = await this.deps.feedback.recentForTopic(userId, topicId, RECENT_FEEDBACK);
      if (recent.length === 0) return null;
      const videos = new Map((await this.deps.videos.findByIds(recent.map((f) => f.videoId))).map((v) => [v.videoId, v]));
      const profile = await this.deps.profiles.get(userId, topicId);
      const input: ITunerInput = {
        topicName: topic.name,
        queries: topic.queries.map((q) => ({ id: q.id, queryText: q.queryText, isActive: q.isActive })),
        currentProfile: profile && profile.version > 0 ? { wants: profile.wants, avoids: profile.avoids } : null,
        feedback: recent
          .filter((f) => videos.has(f.videoId))
          .map((f) => ({
            verdict: f.verdict,
            reasons: f.reasons,
            note: f.note,
            title: videos.get(f.videoId)?.title ?? '',
            channelTitle: videos.get(f.videoId)?.channelTitle ?? null,
          })),
      };
      const result = await this.deps.tuner.tune(input);
      if (!result) return null;
      await this.deps.profiles.saveProfile(userId, topicId, result.wants, result.avoids);
      logger.info('Topic tuned', { topicId, wants: result.wants.length, avoids: result.avoids.length, suggestions: result.suggestions.length });
      for (const hook of this.hooks) {
        try {
          await hook(userId, topic, result, recent);
        } catch (err: unknown) {
          logger.error('Tuning follow-up failed', { topicId, err: err instanceof Error ? err.message : String(err) });
        }
      }
      return result;
    } catch (err: unknown) {
      logger.error('Topic tuning failed', { topicId, err: err instanceof Error ? err.message : String(err) });
      return null;
    }
  }

  private now(): Date {
    return (this.deps.now ?? ((): Date => new Date()))();
  }
}
