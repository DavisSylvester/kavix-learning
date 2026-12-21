import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const TTL_MS: number = 10 * 60 * 1000;

/** Short-lived, HMAC-signed `state` values for the Google OAuth round trip (guards the public callback against forgery). */
export class OAuthStateSigner {

  public constructor(
    private readonly secret: string,
    private readonly now: () => number = Date.now,
  ) {}

  public create(): string {
    const body = `${this.now() + TTL_MS}.${randomBytes(12).toString('base64url')}`;
    return `${body}.${this.sign(body)}`;
  }

  public verify(state: string): boolean {
    const parts = state.split('.');
    if (parts.length !== 3) return false;
    const [expires, nonce, signature] = parts;
    if (!expires || !nonce || !signature) return false;
    const expected = Buffer.from(this.sign(`${expires}.${nonce}`));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false;
    return Number(expires) > this.now();
  }

  private sign(body: string): string {
    return createHmac('sha256', this.secret).update(body).digest('base64url');
  }
}
