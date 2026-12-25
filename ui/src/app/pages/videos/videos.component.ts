import { Component, OnInit, OnDestroy, inject, effect, NgZone, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { PUBLISHED_WITHIN_PRESETS, VideosStateService } from '../../services/videos-state.service';
import { QueueStateService } from '../../services/queue-state.service';
import { QueuePanelComponent } from '../../components/queue-panel/queue-panel.component';
import { FeedbackChipsComponent } from '../../components/feedback-chips/feedback-chips.component';
import { AiPanelComponent } from '../../components/ai-panel/ai-panel.component';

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
  imports: [FormsModule, DatePipe, QueuePanelComponent, FeedbackChipsComponent, AiPanelComponent],
  templateUrl: './videos.component.html',
  styleUrl: './videos.component.scss',
})
export class VideosComponent implements OnInit, OnDestroy {

  readonly state: VideosStateService = inject(VideosStateService);
  readonly queueState: QueueStateService = inject(QueueStateService);
  private readonly ngZone: NgZone = inject(NgZone);
  private readonly route: ActivatedRoute = inject(ActivatedRoute);

  readonly withinPresets: readonly { label: string; value: string }[] = PUBLISHED_WITHIN_PRESETS;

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
    const topicId: string | null = this.route.snapshot.queryParamMap.get('topicId');
    this.state.topicFilter.set(topicId);
    this.state.page.set(1);
    this.state.loadVideos();
    this.state.loadTopics();
    this.state.loadCategories();
    this.state.loadReasons();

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

  readonly openMenuId = signal<string | null>(null);

  toggleMenu(videoId: string): void {
    this.openMenuId.update((id) => (id === videoId ? null : videoId));
  }

  /** Runs a row-menu action and closes the menu. */
  act(action: () => void): void {
    action();
    this.openMenuId.set(null);
  }

  videoUrl(videoId: string): string {
    return `https://www.youtube.com/watch?v=${videoId}`;
  }

  onWithinChange(value: string): void {
    this.state.setPublishedWithin(value ? Number(value) : null);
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
