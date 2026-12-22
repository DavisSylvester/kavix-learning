/** Delivers a rendered digest (email, Telegram, ...). */
export interface IDigestNotifier {
  readonly channel: string;
  send(subject: string, html: string, plainText: string): Promise<void>;
}
