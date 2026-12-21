export interface IRating {
  id: string;
  topicId: string | null;
  videoId: string;
  rating: number;
  feedback: string | null;
  userId: string | null;
  ratedAt: string;
}
