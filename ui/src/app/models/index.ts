export interface TopicLastRun {
  status: string;
  startedAt: string;
  finishedAt: string | null;
  discoveredCount: number;
}

export interface Topic {
  id: number;
  name: string;
  slug: string;
  isActive: number;
  createdAt: string;
  videoCount: number;
  lastRun: TopicLastRun | null;
  queries: TopicQuery[];
}

export interface TopicQuery {
  id: number;
  topicId: number;
  queryText: string;
  priority: number;
  isActive: number;
}

export interface Video {
  videoId: string;
  title: string;
  channelId: string | null;
  channelTitle: string | null;
  publishedAt: string;
  url: string;
  description: string | null;
  thumbnailUrl: string | null;
  firstSeenAt: string;
  isShort: number;
  defaultLanguage: string;
}

export interface TopicsResponse {
  data: Topic[];
  count: number;
}

export interface VideosResponse {
  videos: Video[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Run {
  id: string;
  topicId: number;
  topicName: string | null;
  startedAt: string;
  finishedAt: string | null;
  status: 'running' | 'completed' | 'failed';
  discoveredCount: number;
  shortlistedCount: number;
  emailedCount: number;
}

export interface RunDetail extends Run {
  htmlPath: string | null;
  logPath: string | null;
  lastPublishedAfter: string | null;
}

export interface RunVideo extends Video {
  queryText: string;
  ruleScore: number;
  llmScore: number;
  finalScore: number;
  reason: string | null;
  summary: string | null;
  includedInEmail: 0 | 1;
  rankPosition: number | null;
}

export interface RunsResponse {
  data: Run[];
  count: number;
  page: number;
  pageSize: number;
}

export interface RunVideosResponse {
  videos: RunVideo[];
  total: number;
}

export interface Rating {
  id: number;
  topicId: number;
  videoId: string;
  rating: 1 | 2 | 3 | 4 | 5;
  feedback: string | null;
  ratedAt: string;
}

export interface RatingsResponse {
  ratings: Rating[];
  averageRating: number;
  total: number;
}

export interface Stats {
  totalVideos: number;
  totalTopics: number;
  totalRatings: number;
  runsToday: number;
  videosDiscoveredToday: number;
  avgRating: number;
}
