import { Component, OnInit, inject } from '@angular/core';
import { ServerStatusService } from '../../services/server-status.service';

@Component({
  selector: 'app-server-status',
  standalone: true,
  imports: [],
  templateUrl: './server-status.component.html',
  styleUrl: './server-status.component.scss',
})
export class ServerStatusComponent implements OnInit {
  readonly server: ServerStatusService = inject(ServerStatusService);

  ngOnInit(): void {
    this.server.start();
  }
}
