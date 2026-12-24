import { auth as googleAuth } from '@googleapis/youtube';
import type { IGoogleOAuth } from '../interfaces/index.mjs';

/** Read subscriptions, unsubscribe, create/modify playlists. */
export const YOUTUBE_SCOPE: string = 'https://www.googleapis.com/auth/youtube';

/** Google's OAuth consent flow with offline access, so we get a refresh token. */
export class GoogleOAuth implements IGoogleOAuth {

  public constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
    private readonly redirectUri: string,
  ) {}

  public buildAuthUrl(state: string): string {
    return this.client().generateAuthUrl({ access_type: 'offline', prompt: 'consent', scope: [YOUTUBE_SCOPE], state, include_granted_scopes: false });
  }

  public async exchangeCode(code: string): Promise<{ refreshToken: string | null; scope: string }> {
    const { tokens } = await this.client().getToken(code);
    return { refreshToken: tokens.refresh_token ?? null, scope: tokens.scope ?? YOUTUBE_SCOPE };
  }

  private client(): InstanceType<typeof googleAuth.OAuth2> {
    return new googleAuth.OAuth2(this.clientId, this.clientSecret, this.redirectUri);
  }
}
