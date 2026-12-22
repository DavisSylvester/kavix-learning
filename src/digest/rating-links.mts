import { createHmac, timingSafeEqual } from 'node:crypto';

/** One-click rating links in digest emails, signed so they can't be forged. */
export class RatingLinkSigner {

  public constructor(
    private readonly secret: string,
    private readonly baseUrl: string,
  ) {}

  public get enabled(): boolean {
    return this.secret.length >= 16;
  }

  public link(videoId: string, topicId: string | null, rating: number): string {
    const t = topicId ?? '';
    const sig = this.sign(videoId, t, rating);
    const q = new URLSearchParams({ v: videoId, t, r: String(rating), s: sig });
    return `${this.baseUrl.replace(/\/$/, '')}/rate?${q.toString()}`;
  }

  public verify(videoId: string, topicId: string, rating: number, signature: string): boolean {
    if (!this.enabled) return false;
    const expected = Buffer.from(this.sign(videoId, topicId, rating));
    const given = Buffer.from(signature);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  private sign(videoId: string, topicId: string, rating: number): string {
    return createHmac('sha256', this.secret).update(`${videoId}|${topicId}|${rating}`).digest('base64url');
  }
}
