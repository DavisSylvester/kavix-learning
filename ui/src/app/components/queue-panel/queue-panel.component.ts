import { Component, inject, input } from '@angular/core';
import { CdkDragDrop, CdkDrag, CdkDropList, CdkDragHandle } from '@angular/cdk/drag-drop';
import { RouterLink } from '@angular/router';
import { QueueStateService } from '../../services/queue-state.service';

@Component({
  selector: 'app-queue-panel',
  standalone: true,
  imports: [CdkDrag, CdkDropList, CdkDragHandle, RouterLink],
  templateUrl: './queue-panel.component.html',
  styleUrl: './queue-panel.component.scss',
})
export class QueuePanelComponent {
  readonly queueState = inject(QueueStateService);

  /** When true, hides thumbnails and shrinks padding for use inside the player modal sidebar. */
  readonly compact = input<boolean>(false);

  onDrop(event: CdkDragDrop<unknown[]>): void {
    this.queueState.reorder(event.previousIndex, event.currentIndex);
  }
}
