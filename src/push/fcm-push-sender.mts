import { SignJWT, importPKCS8 } from 'jose';
import type { IPushMessage, IPushSender } from '../interfaces/index.mjs';
import { logger } from '../config/logger.mjs';

type ServiceAccount = { project_id: string; client_email: string; private_key: string; token_uri?: string };
type FetchFn = (input: string, init: RequestInit) => Promise<Response>;

const SCOPE: string = 'https://www.googleapis.com/auth/firebase.messaging';

/**
 * Firebase Cloud Messaging HTTP v1. Signs a service-account JWT (RS256, jose), swaps it for an
 * access token (cached ~55 min) and posts one message per device. Off when no service account is set.
 */
export class FcmPushSender implements IPushSender {

  public readonly enabled: boolean;
  private readonly account: ServiceAccount | null;
  private accessToken: { value: string; expiresAt: number } | null = null;

  public constructor(serviceAccountJson: string, private readonly fetchFn: FetchFn = fetch) {
    this.account = FcmPushSender.parse(serviceAccountJson);
    this.enabled = this.account !== null;
  }

  public async send(token: string, message: IPushMessage): Promise<'sent' | 'invalid' | 'failed'> {
    if (!this.account) return 'failed';
    try {
      const access = await this.token(this.account);
      const res = await this.fetchFn(`https://fcm.googleapis.com/v1/projects/${this.account.project_id}/messages:send`, {
        method: 'POST',
        headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: message.title, body: message.body },
            data: message.data,
            android: { priority: 'normal' },
          },
        }),
      });
      if (res.ok) return 'sent';
      const code = fcmErrorCode(await res.text());
      // Only an explicit UNREGISTERED proves the token is dead. A 404 or INVALID_ARGUMENT can also mean a
      // wrong project or a rejected payload, and deleting the token then would lose a good registration.
      if (code === 'UNREGISTERED') return 'invalid';
      logger.warn('FCM send failed', { status: res.status, code });
      return 'failed';
    } catch (err: unknown) {
      logger.warn('FCM send error', { err: err instanceof Error ? err.message : String(err) });
      return 'failed';
    }
  }

  private async token(acc: ServiceAccount): Promise<string> {
    if (this.accessToken && this.accessToken.expiresAt > Date.now() + 60_000) return this.accessToken.value;
    const tokenUri = acc.token_uri ?? 'https://oauth2.googleapis.com/token';
    const key = await importPKCS8(acc.private_key, 'RS256');
    const now = Math.floor(Date.now() / 1000);
    const assertion = await new SignJWT({ scope: SCOPE })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(acc.client_email)
      .setSubject(acc.client_email)
      .setAudience(tokenUri)
      .setIssuedAt(now)
      .setExpirationTime(now + 3600)
      .sign(key);
    const res = await this.fetchFn(tokenUri, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
    });
    if (!res.ok) throw new Error(`token exchange returned ${res.status}`);
    const body = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!body.access_token) throw new Error('token exchange returned no access_token');
    this.accessToken = { value: body.access_token, expiresAt: Date.now() + Math.min(body.expires_in ?? 3600, 3300) * 1000 };
    return body.access_token;
  }

  private static parse(json: string): ServiceAccount | null {
    if (!json.trim()) return null;
    try {
      const v = JSON.parse(json) as Partial<ServiceAccount>;
      if (!v.project_id || !v.client_email || !v.private_key) {
        logger.warn('FCM_SERVICE_ACCOUNT_JSON is missing project_id, client_email or private_key; push is off');
        return null;
      }
      return { project_id: v.project_id, client_email: v.client_email, private_key: v.private_key, ...(v.token_uri ? { token_uri: v.token_uri } : {}) };
    } catch {
      logger.warn('FCM_SERVICE_ACCOUNT_JSON is not valid JSON; push is off');
      return null;
    }
  }
}

/** The `errorCode` from FCM's structured error details (google.firebase.fcm.v1.FcmError), if any. */
export function fcmErrorCode(body: string): string | null {
  try {
    const parsed = JSON.parse(body) as { error?: { details?: { '@type'?: string; errorCode?: string }[] } };
    const detail = parsed.error?.details?.find((d) => typeof d.errorCode === 'string');
    return detail?.errorCode ?? null;
  } catch {
    return null;
  }
}
