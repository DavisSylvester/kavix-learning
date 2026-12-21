import type { ITopicWithStats } from './i-topic-with-stats';

export interface ITopicsResponse {
  data: ITopicWithStats[];
  count: number;
}
