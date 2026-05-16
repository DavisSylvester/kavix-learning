import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { VideosStateService } from '../../services/videos-state.service';

@Component({
  selector: 'app-videos',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './videos.component.html',
  styleUrl: './videos.component.scss',
})
export class VideosComponent implements OnInit {
  readonly state = inject(VideosStateService);
  private readonly sanitizer = inject(DomSanitizer);

  ngOnInit(): void {
    this.state.loadVideos();
    this.state.loadTopics();
  }

  getEmbedUrl(videoId: string): SafeResourceUrl {
    return this.sanitizer.bypassSecurityTrustResourceUrl(
      `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0`,
    );
  }
}
