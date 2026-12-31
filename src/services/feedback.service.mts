import type { Feedback, FeedbackInput, Reason, Video } from '../types/index.mjs';
import type { IAuthUser, IReasonInfo } from '../interfaces/index.mjs';
import type { FeedbackRepository } from '../repository/feedback.repository.mjs';
import type { TasteRepository } from '../repository/taste.repository.mjs';
import { GLOBAL_SCOPE } from '../repository/taste.repository.mjs';
import type { VideosRepository } from '../repository/videos.repository.mjs';
import type { PreferencesRepository } from '../repository/preferences.repository.mjs';
import type { TopicsRepository } from '../repository/topics.repository.mjs';
import type { RunsRepository } from '../repository/runs.repository.mjs';
import { REASONS, reasonInfo } from '../feedback/taste.mjs';

export type FeedbackResult = {
  feedback: Feedback;
  /** True when a hard rule now hides the video (and, for "Not this channel", its channel). */
  hidden: boolean;
};

/** Runs after a verdict is saved (later phases: taste profile, refined search, tune prompt). */
export type FeedbackFollowUp = (feedback: Feedback, video: Video) => Promise<Record<string, unknown>>;

/** Thumbs-up / thumbs-down with reason chips; each verdict teaches the user's taste rules. */
export class FeedbackService {

  private followUps: FeedbackFollowUp[] = [];

  public constructor(
    private readonly feedback: FeedbackRepository,
    private readonly taste: TasteRepository,
    private readonly videos: VideosRepository,
    private readonly preferences: PreferencesRepository,
    private readonly runs: RunsRepository,
    private readonly topics: TopicsRepository,
  ) {}

  public reasons(): IReasonInfo[] {
    return REASONS;
  }

  /** Registers work to run after each verdict; its return value is merged into the API response. */
  public onFeedback(followUp: FeedbackFollowUp): void {
    this.followUps.push(followUp);
  }

  public async submit(user: IAuthUser, input: FeedbackInput): Promise<(FeedbackResult & Record<string, unknown>) | null> {
    const video = await this.videos.findById(input.videoId);
    if (!video) return null;
    const reasons = [...new Set(input.reasons ?? [])].filter((r) => reasonInfo(r).verdict === input.verdict);
    // A video without a topic from the client is attributed to the caller's topic whose run found it.
    // Someone else's topic id is ignored: feedback only ever tunes the caller's own topics.
    const given = input.topicId !== undefined && input.topicId !== null && (await this.topics.findOwned(input.topicId, user.sub)) ? input.topicId : null;
    const topicId = given ?? (video.source === 'topic' ? await this.runs.latestTopicForVideo(user.sub, video.videoId) : null);
    const saved = await this.feedback.upsert({
      userId: user.sub,
      videoId: video.videoId,
      topicId,
      verdict: input.verdict,
      reasons,
      note: input.note?.trim() || null,
      surface: input.surface ?? 'web',
      watchedSeconds: input.watchedSeconds ?? null,
    });
    const hidden = await this.learn(user.sub, video, topicId, input.verdict, reasons, input.channelScope ?? 'global');
    // The caller's channel and category preferences, as the star ratings used to nudge them.
    const delta = input.verdict === 'up' ? 0.2 : -0.2;
    if (video.channelId) await this.preferences.nudge(user.sub, 'channel', topicId, video.channelId, delta);
    if (video.parentCategory) await this.preferences.nudge(user.sub, 'category', null, video.parentCategory, delta);

    let extra: Record<string, unknown> = {};
    for (const f of this.followUps) extra = { ...extra, ...(await f(saved, video)) };
    return { ...extra, feedback: saved, hidden };
  }

  /** Takes a verdict back: removes it and any hide it caused. Soft weights it moved stay (they fade as more feedback comes). */
  public async remove(user: IAuthUser, videoId: string): Promise<boolean> {
    const removed = await this.feedback.remove(user.sub, videoId);
    await this.taste.removeHardFrom(user.sub, videoId);
    return removed;
  }

  private async learn(userId: string, video: Video, topicId: string | null, verdict: 'up' | 'down', reasons: Reason[], channelScope: 'topic' | 'global'): Promise<boolean> {
    const topicScope = topicId ?? GLOBAL_SCOPE;
    const channel = video.channelId;
    let hidden = false;

    // The verdict alone moves the channel a little, in the topic it came from.
    if (channel) await this.taste.adjust(userId, topicScope, 'channel', channel, verdict === 'up' ? 0.15 : -0.1);

    for (const reason of reasons) {
      switch (reason) {
        case 'no_match':
          // Not what this topic is for: hide it for this user and push its channel down in the topic.
          // The immediate tune (see container) teaches the AI what made it a mismatch.
          if (channel) await this.taste.adjust(userId, topicScope, 'channel', channel, -0.25);
          await this.taste.addHard(userId, GLOBAL_SCOPE, 'seen', video.videoId, video.videoId);
          hidden = true;
          break;
        case 'off_topic':
          if (channel) await this.taste.adjust(userId, topicScope, 'channel', channel, -0.15);
          break;
        case 'too_basic':
          await this.taste.adjust(userId, topicScope, 'pattern', 'too_basic', -0.3);
          await this.taste.adjust(userId, topicScope, 'pattern', 'too_advanced', 0.1);
          break;
        case 'too_advanced':
          await this.taste.adjust(userId, topicScope, 'pattern', 'too_advanced', -0.3);
          await this.taste.adjust(userId, topicScope, 'pattern', 'too_basic', 0.1);
          break;
        case 'clickbait':
          await this.taste.adjust(userId, GLOBAL_SCOPE, 'pattern', 'clickbait', -0.3);
          if (channel) await this.taste.adjust(userId, GLOBAL_SCOPE, 'channel', channel, -0.2);
          break;
        case 'too_long':
          if (video.durationSeconds !== null && video.durationSeconds > 0) {
            await this.taste.lowerDurationCap(userId, Math.round(video.durationSeconds * 0.8));
          }
          break;
        case 'low_quality':
          if (channel) await this.taste.adjust(userId, GLOBAL_SCOPE, 'channel', channel, -0.3);
          break;
        case 'shorts':
          await this.taste.adjust(userId, GLOBAL_SCOPE, 'pattern', 'shorts', -0.5);
          break;
        case 'livestream':
          await this.taste.adjust(userId, GLOBAL_SCOPE, 'pattern', 'livestream', -0.4);
          break;
        case 'reaction_review':
          await this.taste.adjust(userId, GLOBAL_SCOPE, 'pattern', 'reaction_review', -0.4);
          break;
        case 'not_channel':
          if (channel) {
            await this.taste.addHard(userId, channelScope === 'topic' && topicId ? topicId : GLOBAL_SCOPE, 'channel_block', channel, video.videoId);
            hidden = true;
          }
          break;
        case 'already_seen':
          await this.taste.addHard(userId, GLOBAL_SCOPE, 'seen', video.videoId, video.videoId);
          hidden = true;
          break;
        case 'great_depth':
        case 'more_like_this':
          if (channel) await this.taste.adjust(userId, topicScope, 'channel', channel, 0.1);
          break;
        case 'good_channel':
          if (channel) await this.taste.adjust(userId, GLOBAL_SCOPE, 'channel', channel, 0.3);
          break;
        case 'right_level':
          break;
      }
    }
    return hidden;
  }
}
