import type { IPushMessage } from './i-push-message.mjs';

/** Sends a push notification to one device token. */
export interface IPushSender {
  readonly enabled: boolean;
  /** `sent`; `invalid` = the token is gone (uninstalled, expired) and should be dropped; `failed` = try later. */
  send(token: string, message: IPushMessage): Promise<'sent' | 'invalid' | 'failed'>;
}
