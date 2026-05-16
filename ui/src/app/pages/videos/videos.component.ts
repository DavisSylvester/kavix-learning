import { Component, OnInit, OnDestroy, inject, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { VideosStateService } from '../../services/videos-state.service';
import { QueueStateService } from '../../services/queue-state.service';
import { QueuePanelComponent } from '../../components/queue-panel/queue-panel.component';

@Component({
  selector: 'app-videos',
  standalone: true,
  imports: [FormsModule, DatePipe, QueuePanelComponent],
  templateUrl: './videos.component.html',
  styleUrl: './videos.component.scss',
})
export class VideosComponent implements OnInit, OnDestroy {
  readonly state = inject(VideosStateService);
  readonly queueState = inject(QueueStateService);
  private readonly sanitizer = inject(DomSanitizer);

  constructor() {
    // When queueState advances to next video (auto-advance or user click), open it in the player
    effect(() => {
      const video = this.queueState.currentVideo();
      const isPlaying = this.queueState.isPlaying();
      if (video && isPlaying) {
        this.state.openPlayer(video);
      }
    });
  }

  ngOnInit(): void {
    this.state.loadVideos();
    this.state.loadTopics();
    window.addEventListener('message', this.messageHandler);
  }

  ngOnDestroy(): void {
    window.removeEventListener('message', this.messageHandler);
  }

  closePlayer(): void {
    this.state.closePlayer();
    this.queueState.isPlaying.set(false);
  }

  getEmbedUrl(videoId: string): SafeResourceUrl {
    const origin = encodeURIComponent(window.location.origin);
    return this.sanitizer.bypassSecurityTrustResourceUrl(
      `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&enablejsapi=1&origin=${origin}`,
    );
  }

  addSelectedToQueue(): void {
    this.queueState.addManyToQueue(this.state.selectedVideos());
    this.state.clearSelection();
  }

  // YouTube postMessage: state 0 = video ended
  private readonly messageHandler = (event: MessageEvent): void => {
    try {
      const data =
        typeof event.data === 'string'
          ? (JSON.parse(event.data) as Record<string, unknown>)
          : (event.data as Record<string, unknown>);
      if (data?.['event'] === 'onStateChange' && data?.['info'] === 0) {
        this.queueState.onVideoEnded();
      }
    } catch {
      // Non-JSON messages from other iframes — ignore
    }
  };
}
