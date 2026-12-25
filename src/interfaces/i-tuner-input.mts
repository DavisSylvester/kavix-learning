/** What the topic tuner sees: the topic, its queries and one user's recent verdicts. */
export interface ITunerInput {
  topicName: string;
  queries: { id: string; queryText: string; isActive: boolean }[];
  currentProfile: { wants: string[]; avoids: string[] } | null;
  feedback: {
    verdict: 'up' | 'down';
    reasons: string[];
    note: string | null;
    title: string;
    channelTitle: string | null;
  }[];
}
