import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { describeHttpError } from './http-error';
import { withoutPick } from './feedback-logic';
import type { IBetterPick, IFeedbackInput, IQuerySuggestion, ITuningPanel } from '../interfaces';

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
  /** The server asked "Tune this topic?" (after N dislikes). */
  readonly promptTune = signal<boolean>(false);
  readonly deciding = signal<ReadonlySet<string>>(new Set<string>());
  /** Bumped when a suggestion changed the topic's queries, so pages can reload the topic. */
  readonly queriesChanged = signal<number>(0);

  open(topicId: string | null): void {
    if (topicId === this.topicId()) return;
    this.topicId.set(topicId);
    this.panel.set(null);
    this.waitingForPicks.set(false);
    this.promptTune.set(false);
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
        if (p.tunePrompt) this.promptTune.set(true);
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

  /** Yes to "Tune this topic?": resets the counter and tunes now. */
  acceptTunePrompt(): void {
    const id = this.topicId();
    if (!id) return;
    this.promptTune.set(false);
    this.api.markTuningReviewed(id).subscribe({ next: (): void => this.tuneNow(), error: (): void => this.tuneNow() });
  }

  dismissTunePrompt(): void {
    const id = this.topicId();
    this.promptTune.set(false);
    if (id) this.api.markTuningReviewed(id).subscribe({ next: (p): void => this.panel.set(p) });
  }

  decide(s: IQuerySuggestion, accept: boolean): void {
    this.deciding.update((d) => new Set(d).add(s.id));
    this.api.decideSuggestion(s.id, accept).subscribe({
      next: (): void => {
        this.deciding.update((d) => { const n = new Set(d); n.delete(s.id); return n; });
        this.panel.update((p) => (p ? { ...p, suggestions: p.suggestions.filter((x) => x.id !== s.id) } : p));
        if (accept) this.queriesChanged.update((n) => n + 1);
      },
      error: (err: unknown): void => {
        this.deciding.update((d) => { const n = new Set(d); n.delete(s.id); return n; });
        this.error.set(describeHttpError(err, 'Could not save that decision.'));
        this.load();
      },
    });
  }

  /** Called after any verdict in this topic. A dislike starts the wait for refined picks. */
  verdictSent(topicId: string | null, verdict: 'up' | 'down', tunePrompt: boolean = false): void {
    if (!topicId || topicId !== this.topicId() || verdict !== 'down') return;
    if (tunePrompt) this.promptTune.set(true);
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
      next: (res): void => this.verdictSent(id, input.verdict, res.tunePrompt ?? false),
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
