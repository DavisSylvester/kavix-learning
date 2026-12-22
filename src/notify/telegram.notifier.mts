import type { IDigestNotifier } from '../interfaces/index.mjs';

const MAX_LEN: number = 4000;

/** Splits text into chunks of at most `max` characters, preferring to break at line ends. */
export function splitMessage(text: string, max: number = MAX_LEN): string[] {
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > max) {
    const cut = rest.lastIndexOf('\n', max);
    const at = cut > 0 ? cut : max;
    chunks.push(rest.slice(0, at));
    rest = rest.slice(at).replace(/^\n/, '');
  }
  if (rest.length > 0) chunks.push(rest);
  return chunks;
}

/** Sends the plain-text digest through the Telegram Bot API. */
export class TelegramNotifier implements IDigestNotifier {

  public readonly channel: string = 'telegram';

  public constructor(
    private readonly botToken: string,
    private readonly chatId: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  public async send(subject: string, _html: string, plainText: string): Promise<void> {
    for (const chunk of splitMessage(`${subject}\n\n${plainText}`)) {
      let res: Response;
      try {
        res = await this.fetchFn(`https://api.telegram.org/bot${this.botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ chat_id: this.chatId, text: chunk, disable_web_page_preview: true }),
        });
      } catch {
        // The request URL contains the bot token, so never pass the driver's message on.
        throw new Error('Telegram request failed (network)');
      }
      if (!res.ok) throw new Error(`Telegram sendMessage failed with HTTP ${res.status}`);
    }
  }
}
