import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { describeHttpError } from './http-error';
import { withoutPick } from './feedback-logic';
import type { IBetterPick, IFeedbackInput, ITuningPanel } from '../interfaces';

/** A dislike is tuned ~2 minutes later (server debounce); the panel reloads a little after that. */
export const REFRESH_AFTER_DISLIKE_MS: number = 150_000;

/** The AI panel of the topic being viewed: taste profile and Better picks. */
@Injectable({ providedIn: 'root' })
export class TuningStateService {
  private readonly api: ApiService = inject(ApiService);
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;

  readonly topicId = signal<string | null>(null);
  readonly panel = signal<ITuningPanel | null>(null);
  readonly loading = signal<boolean>(false);
  readonly tuning = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  /** Set after a dislike: refined picks are on their way. */
  readonly waitingForPicks = signal<boolean>(false);

  open(topicId: string | null): void {
    if (topicId === this.topicId()) return;
    this.topicId.set(topicId);
    this.panel.set(null);
    this.waitingForPicks.set(false);
    this.clearTimer();
    if (topicId) this.load();
  }

  load(): void {
    const id = this.topicId();
    if (!id) return;
    this.loading.set(true);
    this.api.getTuning(id).subscribe({
      next: (p): void => {
        if (this.topicId() !== id) return;
        this.panel.set(p);
        this.loading.set(false);
        this.error.set(null);
      },
      error: (err: unknown): void => {
        this.loading.set(false);
        this.error.set(describeHttpError(err, 'Could not load the AI panel.'));
      },
    });
  }

  tuneNow(): void {
    const id = this.topicId();
    if (!id || this.tuning()) return;
    this.tuning.set(true);
    this.api.tuneNow(id).subscribe({
      next: (p): void => {
        this.tuning.set(false);
        this.waitingForPicks.set(false);
        if (this.topicId() === id) this.panel.set(p);
      },
      error: (err: unknown): void => {
        this.tuning.set(false);
        this.error.set(describeHttpError(err, 'Tuning failed.'));
      },
    });
  }

  /** Called after any verdict in this topic. A dislike starts the wait for refined picks. */
  verdictSent(topicId: string | null, verdict: 'up' | 'down'): void {
    if (!topicId || topicId !== this.topicId() || verdict !== 'down') return;
    this.waitingForPicks.set(true);
    this.clearTimer();
    this.refreshTimer = setTimeout(() => {
      this.waitingForPicks.set(false);
      this.load();
    }, REFRESH_AFTER_DISLIKE_MS);
  }

  dismiss(pick: IBetterPick): void {
    const id = this.topicId();
    if (!id) return;
    this.removePick(pick.videoId);
    this.api.dismissPick(id, pick.videoId).subscribe({ error: (): void => this.load() });
  }

  sendPickFeedback(pick: IBetterPick, input: Omit<IFeedbackInput, 'videoId' | 'topicId'>): void {
    const id = this.topicId();
    if (!id) return;
    this.removePick(pick.videoId);
    this.api.submitFeedback({ ...input, videoId: pick.videoId, topicId: id }).subscribe({
      next: (): void => this.verdictSent(id, input.verdict),
      error: (err: unknown): void => {
        this.error.set(describeHttpError(err, 'Failed to save your feedback.'));
        this.load();
      },
    });
  }

  private removePick(videoId: string): void {
    this.panel.update((p) => withoutPick(p, videoId));
  }

  private clearTimer(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
  }
}
