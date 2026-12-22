import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ApiService } from '../../services/api.service';
import { describeHttpError } from '../../services/http-error';
import type { IBlockEntry } from '../../interfaces';

@Component({
  selector: 'app-manage',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './manage.component.html',
  styleUrl: './manage.component.scss',
})
export class ManageComponent implements OnInit {
  private readonly api: ApiService = inject(ApiService);

  readonly blocks = signal<IBlockEntry[]>([]);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.getBlocks().subscribe({
      next: (rows: IBlockEntry[]): void => {
        this.blocks.set(rows);
        this.loading.set(false);
      },
      error: (err: unknown): void => {
        this.error.set(describeHttpError(err, 'Failed to load blocked items.'));
        this.loading.set(false);
      },
    });
  }

  unblock(entry: IBlockEntry): void {
    this.api.removeBlock(entry.type, entry.id).subscribe({
      next: (): void =>
        this.blocks.update((all) => all.filter((b) => !(b.type === entry.type && b.id === entry.id))),
      error: (err: unknown): void => this.error.set(describeHttpError(err, 'Failed to unblock.')),
    });
  }

  ofType(type: 'video' | 'channel'): IBlockEntry[] {
    return this.blocks().filter((b) => b.type === type);
  }
}
