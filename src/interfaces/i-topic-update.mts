/** Fields that may change on a topic. */
export interface ITopicUpdate {
  name?: string;
  isActive?: boolean;
  maxAgeDays?: number | null;
}
