import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import type {
  Topic,
  TopicQuery,
  TopicsResponse,
  VideosResponse,
  Run,
  RunDetail,
  RunsResponse,
  RunVideosResponse,
  Rating,
  RatingsResponse,
  Stats,
} from '../models';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly base = '/v1';

  getTopics(): Observable<TopicsResponse> {
    return this.http.get<TopicsResponse>(`${this.base}/topics`);
  }

  createTopic(name: string): Observable<Omit<Topic, 'queries' | 'videoCount'>> {
    return this.http.post<Omit<Topic, 'queries' | 'videoCount'>>(`${this.base}/topics`, { name });
  }

  searchTopic(topicId: number): Observable<{ started: boolean; topicId: number }> {
    return this.http.post<{ started: boolean; topicId: number }>(
      `${this.base}/topics/${topicId}/search`,
      {},
    );
  }

  addQuery(topicId: number, queryText: string, priority: number): Observable<TopicQuery> {
    return this.http.post<TopicQuery>(`${this.base}/topics/${topicId}/queries`, {
      queryText,
      priority,
    });
  }

  updateQuery(queryId: number, queryText: string, priority: number): Observable<TopicQuery> {
    return this.http.put<TopicQuery>(`${this.base}/queries/${queryId}`, { queryText, priority });
  }

  deleteQuery(queryId: number): Observable<{ success: boolean }> {
    return this.http.delete<{ success: boolean }>(`${this.base}/queries/${queryId}`);
  }

  toggleQuery(queryId: number, isActive: number): Observable<TopicQuery> {
    return this.http.patch<TopicQuery>(`${this.base}/queries/${queryId}/toggle`, { isActive });
  }

  deleteVideo(videoId: string, reason: string): Observable<{ success: boolean; deletedVideoId: string }> {
    return this.http.delete<{ success: boolean; deletedVideoId: string }>(
      `${this.base}/videos/${encodeURIComponent(videoId)}`,
      { body: { reason } },
    );
  }

  getVideos(
    page = 1,
    pageSize = 50,
    date?: string,
    englishOnly = true,
    isShort?: '0' | '1',
    topicId?: number,
  ): Observable<VideosResponse> {
    const params: Record<string, string> = {
      page: String(page),
      pageSize: String(pageSize),
      englishOnly: String(englishOnly),
    };
    if (date) params['date'] = date;
    if (isShort !== undefined) params['isShort'] = isShort;
    if (topicId !== undefined) params['topicId'] = String(topicId);
    return this.http.get<VideosResponse>(`${this.base}/videos`, { params });
  }

  public getRuns(params: { topicId?: number; status?: string; page?: number; pageSize?: number } = {}): Observable<RunsResponse> {
    const query: Record<string, string> = {};
    if (params.topicId !== undefined) query['topicId'] = String(params.topicId);
    if (params.status) query['status'] = params.status;
    if (params.page !== undefined) query['page'] = String(params.page);
    if (params.pageSize !== undefined) query['pageSize'] = String(params.pageSize);
    return this.http.get<RunsResponse>(`${this.base}/runs`, { params: query });
  }

  public getRun(id: string): Observable<RunDetail> {
    return this.http.get<RunDetail>(`${this.base}/runs/${id}`);
  }

  public getRunVideos(runId: string): Observable<RunVideosResponse> {
    return this.http.get<RunVideosResponse>(`${this.base}/runs/${runId}/videos`);
  }

  public submitRating(topicId: number, videoId: string, rating: number, feedback?: string): Observable<Rating> {
    return this.http.post<Rating>(`${this.base}/ratings`, { topicId, videoId, rating, feedback });
  }

  public getVideoRatings(videoId: string): Observable<RatingsResponse> {
    return this.http.get<RatingsResponse>(`${this.base}/videos/${encodeURIComponent(videoId)}/ratings`);
  }

  public getStats(): Observable<Stats> {
    return this.http.get<Stats>(`${this.base}/stats`);
  }
}
