/** The Google OAuth consent flow (authorization-code, offline access). */
export interface IGoogleOAuth {
  buildAuthUrl(state: string): string;
  exchangeCode(code: string): Promise<{ refreshToken: string | null; scope: string }>;
}
