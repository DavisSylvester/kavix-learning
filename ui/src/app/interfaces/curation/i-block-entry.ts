export type BlockType = 'video' | 'channel';

export interface IBlockEntry {
  type: BlockType;
  id: string;
  title: string | null;
  createdAt: string;
}
