import { Resend } from 'resend';
import type { IDigestNotifier } from '../interfaces/index.mjs';

/** Sends the digest by email through Resend. */
export class EmailNotifier implements IDigestNotifier {

  public readonly channel: string = 'email';

  public constructor(
    private readonly resend: Resend,
    private readonly from: string,
    private readonly to: string,
  ) {}

  public async send(subject: string, html: string, plainText: string): Promise<void> {
    const result = await this.resend.emails.send({ from: this.from, to: [this.to], subject, html, text: plainText });
    if (result.error) throw new Error(`Resend: ${result.error.message}`);
  }
}
