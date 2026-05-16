import { Component, OnInit, inject } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { RunsStateService } from '../../services/runs-state.service';

@Component({
  selector: 'app-runs',
  standalone: true,
  imports: [CommonModule, DatePipe],
  templateUrl: './runs.component.html',
  styleUrl: './runs.component.scss',
})
export class RunsComponent implements OnInit {
  readonly state: RunsStateService = inject(RunsStateService);

  ngOnInit(): void {
    this.state.loadRuns();
  }
}
