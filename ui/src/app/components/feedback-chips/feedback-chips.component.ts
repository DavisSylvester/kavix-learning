import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { IReasonInfo, Verdict } from '../../interfaces';
import { chipsFor } from '../../services/feedback-logic';

/** What the user chose; the parent adds the video and topic and sends it. */
export interface IFeedbackChoice {
  verdict: Verdict;
  reasons: string[];
  note: string | null;
  channelScope: 'topic' | 'global';
}

/**
 * Thumbs up / thumbs down with reason chips. A thumb opens the chips for that direction;
 * "Save" sends the choice. Clicking the active thumb again takes the verdict back.
 */
@Component({
  selector: 'app-feedback-chips',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './feedback-chips.component.html',
  styleUrl: './feedback-chips.component.scss',
})
export class FeedbackChipsComponent {

  readonly verdict = input<Verdict | null>(null);
  readonly reasons = input<IReasonInfo[]>([]);
  readonly busy = input<boolean>(false);
  /** Whether the video came from a topic (enables "this topic only" for channel hides). */
  readonly inTopic = input<boolean>(false);

  readonly submitted = output<IFeedbackChoice>();
  readonly cleared = output<void>();

  readonly open = signal<Verdict | null>(null);
  readonly picked = signal<ReadonlySet<string>>(new Set<string>());
  readonly note = signal<string>('');
  readonly channelScope = signal<'topic' | 'global'>('global');

  readonly chips = computed<IReasonInfo[]>(() => chipsFor(this.reasons(), this.open()));

  readonly blocksChannel = computed<boolean>(() => this.picked().has('not_channel'));

  thumb(dir: Verdict): void {
    if (this.busy()) return;
    if (this.open() === dir) {
      this.open.set(null);
      return;
    }
    if (this.verdict() === dir && this.open() === null) {
      this.cleared.emit();
      return;
    }
    this.picked.set(new Set<string>());
    this.note.set('');
    this.channelScope.set('global');
    this.open.set(dir);
  }

  /** "Doesn't match criteria": sent at once, no panel. The server hides it and the AI learns why. */
  noMatch(): void {
    if (this.busy()) return;
    this.open.set(null);
    this.submitted.emit({ verdict: 'down', reasons: ['no_match'], note: null, channelScope: 'global' });
  }

  toggle(id: string): void {
    this.picked.update((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  save(): void {
    const dir = this.open();
    if (!dir) return;
    this.submitted.emit({ verdict: dir, reasons: [...this.picked()], note: this.note().trim() || null, channelScope: this.channelScope() });
    this.open.set(null);
  }

  cancel(): void {
    this.open.set(null);
  }
}
