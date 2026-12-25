/** What the AI learned about the caller's taste for one topic. */
export interface ITopicProfile {
  userId: string;
  topicId: string;
  wants: string[];
  avoids: string[];
  version: number;
  updatedAt: string | null;
}
