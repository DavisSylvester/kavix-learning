import { Component } from '@angular/core';

/** Public privacy policy. Linked from the Google OAuth consent screen and the Play listing; no sign-in needed. */
@Component({
  selector: 'app-privacy',
  standalone: true,
  imports: [],
  templateUrl: './privacy.component.html',
  styleUrl: './privacy.component.scss',
})
export class PrivacyComponent {

  public readonly lastUpdated: string = 'December 22, 2026';
}
