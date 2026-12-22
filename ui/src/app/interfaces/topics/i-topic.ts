import type { ITopicQuery } from './i-topic-query';

export interface ITopic {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  maxAgeDays: number | null;
  queries: ITopicQuery[];
  createdAt: string;
}
