import { Component, OnInit, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { RunsStateService } from '../../services/runs-state.service';

@Component({
  selector: 'app-runs',
  standalone: true,
  imports: [DatePipe, RouterLink],
  templateUrl: './runs.component.html',
  styleUrl: './runs.component.scss',
})
export class RunsComponent implements OnInit {
  readonly state: RunsStateService = inject(RunsStateService);

  ngOnInit(): void {
    this.state.loadRuns();
  }
}
