import { Component, OnInit, OnDestroy, inject, effect, NgZone } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { VideosStateService } from '../../services/videos-state.service';
import { QueueStateService } from '../../services/queue-state.service';
import { QueuePanelComponent } from '../../components/queue-panel/queue-panel.component';

interface YTPlayerEvent {
  data: number;
}

interface YTPlayer {
  destroy(): void;
}

type YTWindow = Window & {
  YT?: { Player: new (el: HTMLElement | string, opts: object) => YTPlayer };
  onYouTubeIframeAPIReady?: () => void;
};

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
  private readonly ngZone = inject(NgZone);

  private ytPlayer: YTPlayer | null = null;
  private ytApiReady = false;
  private pendingVideoId: string | null = null;

  constructor() {
    // When queueState advances (auto-advance or user click), open the player
    effect(() => {
      const video = this.queueState.currentVideo();
      const isPlaying = this.queueState.isPlaying();
      if (video && isPlaying) {
        this.state.openPlayer(video);
      }
    });

    // Initialize or destroy the YT player when the modal opens/closes
    effect(() => {
      const video = this.state.selectedVideo();
      if (video) {
        // Defer so Angular renders the #yt-player container first
        setTimeout(() => this.initPlayer(video.videoId), 0);
      } else {
        this.destroyPlayer();
      }
    });
  }

  ngOnInit(): void {
    this.state.loadVideos();
    this.state.loadTopics();

    const win = window as YTWindow;
    if (win.YT?.Player) {
      this.ytApiReady = true;
    } else {
      const prev = win.onYouTubeIframeAPIReady;
      win.onYouTubeIframeAPIReady = () => {
        this.ngZone.run(() => {
          this.ytApiReady = true;
          if (this.pendingVideoId) {
            this.initPlayer(this.pendingVideoId);
            this.pendingVideoId = null;
          }
        });
        prev?.();
      };
    }
  }

  ngOnDestroy(): void {
    this.destroyPlayer();
  }

  closePlayer(): void {
    this.destroyPlayer();
    this.state.closePlayer();
    this.queueState.isPlaying.set(false);
  }

  addSelectedToQueue(): void {
    this.queueState.addManyToQueue(this.state.selectedVideos());
    this.state.clearSelection();
  }

  private initPlayer(videoId: string): void {
    this.destroyPlayer();

    const win = window as YTWindow;
    if (!win.YT?.Player || !this.ytApiReady) {
      this.pendingVideoId = videoId;
      return;
    }

    const container = document.getElementById('yt-player');
    if (!container) {
      this.pendingVideoId = videoId;
      return;
    }

    this.ytPlayer = new win.YT.Player(container, {
      videoId,
      playerVars: { autoplay: 1, rel: 0 },
      events: {
        onStateChange: (event: YTPlayerEvent) => {
          if (event.data === 0) {
            this.ngZone.run(() => this.queueState.onVideoEnded());
          }
        },
      },
    });
  }

  private destroyPlayer(): void {
    this.ytPlayer?.destroy();
    this.ytPlayer = null;
    this.pendingVideoId = null;
  }
}
