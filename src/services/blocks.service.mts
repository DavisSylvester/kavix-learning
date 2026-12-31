import type { BlockEntry, BlocksRepository } from '../repository/blocks.repository.mjs';

/** Block and unblock videos or whole channels, per user. Blocked ones never appear in that user's lists, digests or runs. */
export class BlocksService {

  public constructor(private readonly blocks: BlocksRepository) {}

  public async list(userId: string): Promise<BlockEntry[]> {
    return this.blocks.list(userId);
  }

  public async add(userId: string, type: 'video' | 'channel', id: string, title: string | null): Promise<void> {
    await this.blocks.add(userId, type, id, title);
  }

  public async remove(userId: string, type: 'video' | 'channel', id: string): Promise<boolean> {
    return this.blocks.remove(userId, type, id);
  }
}
