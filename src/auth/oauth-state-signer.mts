import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const TTL_MS: number = 10 * 60 * 1000;

/**
 * Short-lived, HMAC-signed `state` values for the Google OAuth round trip. The state names the user who
 * started the connection, so the public callback knows whose YouTube account it is (and cannot be forged).
 */
export class OAuthStateSigner {

  public constructor(
    private readonly secret: string,
    private readonly now: () => number = Date.now,
  ) {}

  public create(userId: string): string {
    const body = `${this.now() + TTL_MS}.${randomBytes(12).toString('base64url')}.${Buffer.from(userId).toString('base64url')}`;
    return `${body}.${this.sign(body)}`;
  }

  /** The user who started the connection, or null when the state is forged, malformed or expired. */
  public verify(state: string): string | null {
    const parts = state.split('.');
    if (parts.length !== 4) return null;
    const [expires, nonce, user, signature] = parts;
    if (!expires || !nonce || !user || !signature) return null;
    const expected = Buffer.from(this.sign(`${expires}.${nonce}.${user}`));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    if (Number(expires) <= this.now()) return null;
    const userId = Buffer.from(user, 'base64url').toString('utf8');
    return userId.length > 0 ? userId : null;
  }

  private sign(body: string): string {
    return createHmac('sha256', this.secret).update(body).digest('base64url');
  }
}
