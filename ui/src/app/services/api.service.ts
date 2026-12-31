import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import type {
  BlockType,
  IAccessRequest,
  IBlockEntry,
  IDigest,
  IInviteCreated,
  IInviteInput,
  IInvitesResponse,
  IMe,
  IPlaylistResult,
  IQueueItem,
  IRating,
  IReasonInfo,
  IFeedbackInput,
  IFeedbackResult,
  ITuningPanel,
  IQuerySuggestion,
  IRatingsResponse,
  IRun,
  IRunVideosResponse,
  IRunsResponse,
  ISearchStarted,
  IStats,
  ISubscriptionStatus,
  ISuccess,
  ITopic,
  ITopicPatch,
  ITopicQuery,
  ITopicsResponse,
  IVideoQuery,
  IVideosResponse,
} from '../interfaces';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly base: string = '/v1';

  // ── Me / status ────────────────────────────────────────────────────────────
  public getMe(): Observable<IMe> {
    return this.http.get<IMe>(`${this.base}/me`);
  }

  /** Public readiness probe (no token). */
  public getReady(): Observable<{ status: string; db?: string }> {
    return this.http.get<{ status: string; db?: string }>('/ready');
  }

  public getStats(): Observable<IStats> {
    return this.http.get<IStats>(`${this.base}/stats`);
  }

  // ── Topics & queries ───────────────────────────────────────────────────────
  public getTopics(): Observable<ITopicsResponse> {
    return this.http.get<ITopicsResponse>(`${this.base}/topics`);
  }

  public createTopic(name: string, maxAgeDays: number | null): Observable<ITopic> {
    const body: { name: string; maxAgeDays?: number } = { name };
    if (maxAgeDays !== null) body.maxAgeDays = maxAgeDays;
    return this.http.post<ITopic>(`${this.base}/topics`, body);
  }

  public updateTopic(topicId: string, patch: ITopicPatch): Observable<ITopic> {
    return this.http.patch<ITopic>(`${this.base}/topics/${topicId}`, patch);
  }

  public deleteTopic(topicId: string): Observable<{ success: boolean; deletedId: string }> {
    return this.http.delete<{ success: boolean; deletedId: string }>(`${this.base}/topics/${topicId}`);
  }

  public searchTopic(topicId: string): Observable<ISearchStarted> {
    return this.http.post<ISearchStarted>(`${this.base}/topics/${topicId}/search`, {});
  }

  public addQuery(topicId: string, queryText: string, priority: number): Observable<ITopicQuery> {
    return this.http.post<ITopicQuery>(`${this.base}/topics/${topicId}/queries`, {
      queryText,
      priority,
    });
  }

  public updateQuery(queryId: string, queryText: string, priority: number): Observable<ITopicQuery> {
    return this.http.put<ITopicQuery>(`${this.base}/queries/${queryId}`, { queryText, priority });
  }

  public deleteQuery(queryId: string): Observable<ISuccess> {
    return this.http.delete<ISuccess>(`${this.base}/queries/${queryId}`);
  }

  public toggleQuery(queryId: string, isActive: boolean): Observable<ITopicQuery> {
    return this.http.patch<ITopicQuery>(`${this.base}/queries/${queryId}/toggle`, { isActive });
  }

  // ── Videos & ratings ───────────────────────────────────────────────────────
  public getVideos(q: IVideoQuery): Observable<IVideosResponse> {
    let params: HttpParams = new HttpParams()
      .set('page', String(q.page))
      .set('pageSize', String(q.pageSize))
      .set('englishOnly', String(q.englishOnly));
    if (q.date) params = params.set('date', q.date);
    if (q.isShort !== undefined) params = params.set('isShort', String(q.isShort));
    if (q.topicId) params = params.set('topicId', q.topicId);
    if (q.source) params = params.set('source', q.source);
    if (q.category) params = params.set('category', q.category);
    if (q.publishedWithinDays !== undefined) {
      params = params.set('publishedWithinDays', String(q.publishedWithinDays));
    }
    return this.http.get<IVideosResponse>(`${this.base}/videos`, { params });
  }

  public getCategories(): Observable<string[]> {
    return this.http.get<string[]>(`${this.base}/videos/categories`);
  }

  public setCategory(
    videoId: string,
    parentCategory: string,
    subCategory: string | null,
  ): Observable<ISuccess> {
    return this.http.patch<ISuccess>(`${this.base}/videos/${encodeURIComponent(videoId)}/category`, {
      parentCategory,
      subCategory,
    });
  }

  public setShort(videoId: string, isShort: boolean): Observable<ISuccess> {
    return this.http.patch<ISuccess>(`${this.base}/videos/${encodeURIComponent(videoId)}/short`, {
      isShort,
    });
  }

  public deleteVideo(videoId: string): Observable<{ success: boolean; deletedVideoId: string }> {
    return this.http.delete<{ success: boolean; deletedVideoId: string }>(
      `${this.base}/videos/${encodeURIComponent(videoId)}`,
    );
  }

  public submitRating(videoId: string, rating: number, topicId?: string | null): Observable<IRating> {
    const body: { videoId: string; rating: number; topicId?: string } = { videoId, rating };
    if (topicId) body.topicId = topicId;
    return this.http.post<IRating>(`${this.base}/ratings`, body);
  }

  // ── Feedback (thumbs + reason chips) ───────────────────────────────────────
  public getFeedbackReasons(): Observable<{ reasons: IReasonInfo[] }> {
    return this.http.get<{ reasons: IReasonInfo[] }>(`${this.base}/feedback/reasons`);
  }

  public submitFeedback(input: IFeedbackInput): Observable<IFeedbackResult> {
    return this.http.post<IFeedbackResult>(`${this.base}/feedback`, input);
  }

  public removeFeedback(videoId: string): Observable<ISuccess> {
    return this.http.delete<ISuccess>(`${this.base}/feedback/${encodeURIComponent(videoId)}`);
  }

  // ── Tuning (AI panel per topic) ─────────────────────────────────────────────
  public getTuning(topicId: string): Observable<ITuningPanel> {
    return this.http.get<ITuningPanel>(`${this.base}/topics/${encodeURIComponent(topicId)}/tuning`);
  }

  public tuneNow(topicId: string): Observable<ITuningPanel> {
    return this.http.post<ITuningPanel>(`${this.base}/topics/${encodeURIComponent(topicId)}/tuning/run`, {});
  }

  public markTuningReviewed(topicId: string): Observable<ITuningPanel> {
    return this.http.post<ITuningPanel>(`${this.base}/topics/${encodeURIComponent(topicId)}/tuning/reviewed`, {});
  }

  public decideSuggestion(id: string, accept: boolean): Observable<{ suggestion: IQuerySuggestion }> {
    return this.http.post<{ suggestion: IQuerySuggestion }>(
      `${this.base}/suggestions/${encodeURIComponent(id)}/${accept ? 'accept' : 'reject'}`,
      {},
    );
  }

  public dismissPick(topicId: string, videoId: string): Observable<ISuccess> {
    return this.http.post<ISuccess>(
      `${this.base}/topics/${encodeURIComponent(topicId)}/better-picks/${encodeURIComponent(videoId)}/dismiss`,
      {},
    );
  }

  public getVideoRatings(videoId: string): Observable<IRatingsResponse> {
    return this.http.get<IRatingsResponse>(`${this.base}/videos/${encodeURIComponent(videoId)}/ratings`);
  }

  // ── Runs ───────────────────────────────────────────────────────────────────
  public getRuns(
    params: { topicId?: string; status?: string; page?: number; pageSize?: number } = {},
  ): Observable<IRunsResponse> {
    let p: HttpParams = new HttpParams();
    if (params.topicId) p = p.set('topicId', params.topicId);
    if (params.status) p = p.set('status', params.status);
    if (params.page !== undefined) p = p.set('page', String(params.page));
    if (params.pageSize !== undefined) p = p.set('pageSize', String(params.pageSize));
    return this.http.get<IRunsResponse>(`${this.base}/runs`, { params: p });
  }

  public getRun(id: string): Observable<IRun> {
    return this.http.get<IRun>(`${this.base}/runs/${id}`);
  }

  public getRunVideos(runId: string): Observable<IRunVideosResponse> {
    return this.http.get<IRunVideosResponse>(`${this.base}/runs/${runId}/videos`);
  }

  // ── Queue ──────────────────────────────────────────────────────────────────
  public getQueue(): Observable<IQueueItem[]> {
    return this.http.get<IQueueItem[]>(`${this.base}/queue`);
  }

  public addToQueue(videoId: string): Observable<IQueueItem> {
    return this.http.post<IQueueItem>(`${this.base}/queue`, { videoId });
  }

  public reorderQueue(videoIds: string[]): Observable<IQueueItem[]> {
    return this.http.put<IQueueItem[]>(`${this.base}/queue/order`, { videoIds });
  }

  public removeFromQueue(videoId: string): Observable<ISuccess> {
    return this.http.delete<ISuccess>(`${this.base}/queue/${encodeURIComponent(videoId)}`);
  }

  public clearQueue(): Observable<{ removed: number }> {
    return this.http.delete<{ removed: number }>(`${this.base}/queue`);
  }

  public createPlaylist(title?: string): Observable<IPlaylistResult> {
    return this.http.post<IPlaylistResult>(`${this.base}/queue/playlist`, title ? { title } : {});
  }

  // ── Curation ───────────────────────────────────────────────────────────────
  public getBlocks(): Observable<IBlockEntry[]> {
    return this.http.get<IBlockEntry[]>(`${this.base}/blocks`);
  }

  public addBlock(type: BlockType, id: string, title: string | null): Observable<ISuccess> {
    return this.http.post<ISuccess>(`${this.base}/blocks`, { type, id, title });
  }

  public removeBlock(type: BlockType, id: string): Observable<ISuccess> {
    return this.http.delete<ISuccess>(
      `${this.base}/blocks/${type}/${encodeURIComponent(id)}`,
    );
  }

  // ── Users (admin only) ─────────────────────────────────────────────────────
  public getInvites(): Observable<IInvitesResponse> {
    return this.http.get<IInvitesResponse>(`${this.base}/admin/invites`);
  }

  public createInvite(input: IInviteInput): Observable<IInviteCreated> {
    return this.http.post<IInviteCreated>(`${this.base}/admin/invites`, input);
  }

  public revokeInvite(email: string): Observable<{ auth0Blocked: boolean }> {
    return this.http.delete<{ auth0Blocked: boolean }>(`${this.base}/admin/invites/${encodeURIComponent(email)}`);
  }

  public getAccessRequests(): Observable<{ data: IAccessRequest[] }> {
    return this.http.get<{ data: IAccessRequest[] }>(`${this.base}/admin/access-requests`);
  }

  public dismissAccessRequest(email: string): Observable<ISuccess> {
    return this.http.delete<ISuccess>(`${this.base}/admin/access-requests/${encodeURIComponent(email)}`);
  }

  public newPasswordLink(email: string): Observable<{ setPasswordUrl: string }> {
    return this.http.post<{ setPasswordUrl: string }>(
      `${this.base}/admin/invites/${encodeURIComponent(email)}/password-link`,
      {},
    );
  }

  // ── Subscriptions & digest ─────────────────────────────────────────────────
  public getSubscriptionStatus(): Observable<ISubscriptionStatus> {
    return this.http.get<ISubscriptionStatus>(`${this.base}/subscriptions/status`);
  }

  public connectSubscriptions(): Observable<{ authUrl: string }> {
    return this.http.post<{ authUrl: string }>(`${this.base}/subscriptions/connect`, {});
  }

  public runSubscriptions(): Observable<{ runId: string }> {
    return this.http.post<{ runId: string }>(`${this.base}/subscriptions/run`, {});
  }

  public unsubscribeChannel(channelId: string): Observable<ISuccess> {
    return this.http.post<ISuccess>(
      `${this.base}/channels/${encodeURIComponent(channelId)}/unsubscribe`,
      {},
    );
  }

  public getLatestDigest(source?: 'topic' | 'subscription'): Observable<IDigest> {
    let params: HttpParams = new HttpParams();
    if (source) params = params.set('source', source);
    return this.http.get<IDigest>(`${this.base}/digest/latest`, { params });
  }
}
