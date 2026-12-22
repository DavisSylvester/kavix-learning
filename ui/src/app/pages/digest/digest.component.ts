import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ApiService } from '../../services/api.service';
import { describeHttpError } from '../../services/http-error';
import type { IDigest } from '../../interfaces';

type DigestSource = 'all' | 'topic' | 'subscription';

@Component({
  selector: 'app-digest',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './digest.component.html',
  styleUrl: './digest.component.scss',
})
export class DigestComponent implements OnInit {
  private readonly api: ApiService = inject(ApiService);

  readonly digest = signal<IDigest | null>(null);
  readonly source = signal<DigestSource>('all');
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  readonly sources: readonly { value: DigestSource; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'topic', label: 'Topics' },
    { value: 'subscription', label: 'Subscriptions' },
  ];

  ngOnInit(): void {
    this.load();
  }

  setSource(source: DigestSource): void {
    this.source.set(source);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    const src: DigestSource = this.source();
    this.api.getLatestDigest(src === 'all' ? undefined : src).subscribe({
      next: (d: IDigest): void => {
        this.digest.set(d);
        this.loading.set(false);
      },
      error: (err: unknown): void => {
        this.digest.set(null);
        this.error.set(describeHttpError(err, 'Failed to load the digest.'));
        this.loading.set(false);
      },
    });
  }
}
