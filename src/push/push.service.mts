import type { IPushMessage, IPushSender } from '../interfaces/index.mjs';
import type { DevicesRepository } from '../repository/devices.repository.mjs';
import { logger } from '../config/logger.mjs';

/** Push notifications for tuning events. Dead tokens are dropped as FCM reports them. */
export class PushService {

  public constructor(
    private readonly sender: IPushSender,
    private readonly devices: DevicesRepository,
    /** Suggestions need the owner's review, so they go to the owner's phones. */
    private readonly ownerSub: string,
  ) {}

  public get enabled(): boolean {
    return this.sender.enabled;
  }

  public async register(userId: string, token: string, platform: 'android' | 'ios' | 'web'): Promise<void> {
    await this.devices.register(token, userId, platform);
  }

  public async unregister(userId: string, token: string): Promise<boolean> {
    return this.devices.remove(token, userId);
  }

  /** "New tuning suggestions" for a topic, to the owner. Returns how many devices got it. */
  public async newSuggestions(topicId: string, topicName: string, count: number): Promise<number> {
    if (!this.ownerSub || count <= 0) return 0;
    return this.toUser(this.ownerSub, {
      title: `${topicName}: ${count} suggested change${count === 1 ? '' : 's'}`,
      body: 'The AI has ideas for this topic\'s searches. Tap to review.',
      data: { kind: 'suggestions', topicId },
    });
  }

  public async toUser(userId: string, message: IPushMessage): Promise<number> {
    if (!this.sender.enabled) return 0;
    let sent = 0;
    for (const token of await this.devices.tokensFor(userId)) {
      const r = await this.sender.send(token, message);
      if (r === 'sent') sent++;
      if (r === 'invalid') await this.devices.remove(token);
    }
    logger.info('Push sent', { kind: message.data['kind'] ?? null, sent });
    return sent;
  }
}
