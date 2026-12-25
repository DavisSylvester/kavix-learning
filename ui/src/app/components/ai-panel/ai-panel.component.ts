import { Component, effect, inject, input, output } from '@angular/core';
import { TuningStateService } from '../../services/tuning-state.service';
import { FeedbackChipsComponent, type IFeedbackChoice } from '../feedback-chips/feedback-chips.component';
import type { IBetterPick, IReasonInfo } from '../../interfaces';

/** The topic's AI panel: Better picks from refined searches (later: taste profile and query suggestions). */
@Component({
  selector: 'app-ai-panel',
  standalone: true,
  imports: [FeedbackChipsComponent],
  templateUrl: './ai-panel.component.html',
  styleUrl: './ai-panel.component.scss',
})
export class AiPanelComponent {

  readonly state: TuningStateService = inject(TuningStateService);

  readonly topicId = input.required<string>();
  readonly reasons = input<IReasonInfo[]>([]);
  readonly play = output<IBetterPick>();

  constructor() {
    effect(() => this.state.open(this.topicId()));
  }

  feedback(pick: IBetterPick, choice: IFeedbackChoice): void {
    this.state.sendPickFeedback(pick, {
      verdict: choice.verdict,
      reasons: choice.reasons,
      note: choice.note,
      surface: 'web',
      channelScope: choice.channelScope,
    });
  }
}
