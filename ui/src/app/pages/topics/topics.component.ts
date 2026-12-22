import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MAX_AGE_PRESETS, TopicsStateService } from '../../services/topics-state.service';

@Component({
  selector: 'app-topics',
  standalone: true,
  imports: [FormsModule, DatePipe, RouterLink],
  templateUrl: './topics.component.html',
  styleUrl: './topics.component.scss',
})
export class TopicsComponent implements OnInit {
  readonly state: TopicsStateService = inject(TopicsStateService);
  readonly presets: readonly { label: string; value: string }[] = MAX_AGE_PRESETS;

  ngOnInit(): void {
    this.state.loadTopics();
  }
}
