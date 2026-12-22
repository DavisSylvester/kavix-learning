import type { BlockEntry, BlocksRepository } from '../repository/blocks.repository.mjs';

/** Block and unblock videos or whole channels. Blocked ones never appear in lists, digests or runs. */
export class BlocksService {

  public constructor(private readonly blocks: BlocksRepository) {}

  public async list(): Promise<BlockEntry[]> {
    return this.blocks.list();
  }

  public async add(type: 'video' | 'channel', id: string, title: string | null): Promise<void> {
    await this.blocks.add(type, id, title);
  }

  public async remove(type: 'video' | 'channel', id: string): Promise<boolean> {
    return this.blocks.remove(type, id);
  }
}
