import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { IAuthUser, ITokenVerifier } from '../interfaces/index.mjs';
import { logger } from '../config/logger.mjs';

/** Namespaced claim the `youtube-digest-allowlist` Action adds (Auth0 drops non-namespaced claims). */
export const claimKey = (name: string): string => `https://api.youtube-digest.local/${name}`;

/** Verifies Auth0 access tokens (RS256) against the tenant's JWKS, issuer and audience. */
export class JwksTokenVerifier implements ITokenVerifier {

  public constructor(
    private readonly keys: JWTVerifyGetKey,
    private readonly issuer: string,
    private readonly audience: string,
  ) {}

  public static forAuth0(domain: string, audience: string): JwksTokenVerifier {
    const keys = createRemoteJWKSet(new URL(`https://${domain}/.well-known/jwks.json`));
    return new JwksTokenVerifier(keys, `https://${domain}/`, audience);
  }

  public async verify(token: string): Promise<IAuthUser | null> {
    try {
      const { payload } = await jwtVerify(token, this.keys, { issuer: this.issuer, audience: this.audience, algorithms: ['RS256'] });
      if (typeof payload.sub !== 'string') return null;
      const email = payload[claimKey('email')];
      return { sub: payload.sub, email: typeof email === 'string' ? email : null };
    } catch (err: unknown) {
      logger.warn('Rejected access token', { reason: err instanceof Error ? err.message : String(err) });
      return null;
    }
  }
}
