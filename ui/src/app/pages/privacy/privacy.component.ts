import { AfterViewInit, Component, inject } from '@angular/core';
import { ViewportScroller } from '@angular/common';
import { ActivatedRoute } from '@angular/router';

/** Public privacy policy. Linked from the Google OAuth consent screen and the Play listing; no sign-in needed. */
@Component({
  selector: 'app-privacy',
  standalone: true,
  imports: [],
  templateUrl: './privacy.component.html',
  styleUrl: './privacy.component.scss',
})
export class PrivacyComponent implements AfterViewInit {

  public readonly lastUpdated: string = 'December 23, 2026';

  private readonly route: ActivatedRoute = inject(ActivatedRoute);
  private readonly scroller: ViewportScroller = inject(ViewportScroller);

  /**
   * Scrolls to the URL fragment once the page has rendered, so the Play data-deletion link
   * (`/privacy#account-deletion`) lands on that section even on a cold load.
   */
  public ngAfterViewInit(): void {
    const fragment: string | null = this.route.snapshot.fragment;
    if (fragment) {
      setTimeout((): void => this.scroller.scrollToAnchor(fragment));
    }
  }
}
