import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:kavix_learning/core/api/api_client.dart';
import 'package:kavix_learning/core/api/json_helpers.dart';
import 'package:kavix_learning/core/auth/auth_provider.dart';
import 'package:kavix_learning/features/digest/models/digest.dart';
import 'package:kavix_learning/features/feedback/models/feedback_result.dart';
import 'package:kavix_learning/features/feedback/models/reason_info.dart';
import 'package:kavix_learning/features/manage/models/block_entry.dart';
import 'package:kavix_learning/features/queue/models/queue_item.dart';
import 'package:kavix_learning/features/runs/models/run.dart';
import 'package:kavix_learning/features/subscriptions/models/subscription_status.dart';
import 'package:kavix_learning/features/topics/models/topic.dart';
import 'package:kavix_learning/features/tuning/models/tuning_panel.dart';
import 'package:kavix_learning/features/videos/models/video.dart';
import 'package:kavix_learning/features/videos/models/video_filter.dart';

final dioProvider = Provider<Dio>((ref) {
  return createDioClient(
    auth: ref.watch(authServiceProvider),
    onAuthFailure: () => ref.read(authProvider.notifier).sessionExpired(),
  );
});

final publicDioProvider = Provider<Dio>((ref) => createPublicDio());

final apiServiceProvider = Provider<ApiService>((ref) {
  return ApiService(ref.watch(dioProvider));
});

/// Typed wrapper over the `/v1` REST API (see docs/api-v2.md).
class ApiService {
  final Dio _dio;

  ApiService(this._dio);

  Future<Map<String, dynamic>> _obj(Future<Response<dynamic>> call) async {
    final response = await call;
    final data = response.data;
    return data is Map<String, dynamic> ? data : <String, dynamic>{};
  }

  Future<List<dynamic>> _list(Future<Response<dynamic>> call) async {
    final response = await call;
    final data = response.data;
    return data is List ? data : const [];
  }

  // Me ------------------------------------------------------------------

  Future<Map<String, dynamic>> getMe() => _obj(_dio.get<dynamic>('/me'));

  // Topics --------------------------------------------------------------

  Future<List<Topic>> getTopics() async {
    final body = await _obj(_dio.get<dynamic>('/topics'));
    return asMapList(body['data']).map(Topic.fromJson).toList();
  }

  Future<Topic> createTopic(String name, {int? maxAgeDays}) async {
    final body = await _obj(_dio.post<dynamic>('/topics', data: {
      'name': name,
      'maxAgeDays': ?maxAgeDays,
    }));
    return Topic.fromJson(body);
  }

  /// [maxAgeDays] null with [clearMaxAge] true sends an explicit `null`.
  Future<Topic> updateTopic(
    String id, {
    String? name,
    bool? isActive,
    int? maxAgeDays,
    bool clearMaxAge = false,
  }) async {
    final data = <String, dynamic>{
      'name': ?name,
      'isActive': ?isActive,
      if (clearMaxAge) 'maxAgeDays': null else 'maxAgeDays': ?maxAgeDays,
    };
    return Topic.fromJson(await _obj(_dio.patch<dynamic>('/topics/$id', data: data)));
  }

  Future<void> deleteTopic(String id) => _dio.delete<dynamic>('/topics/$id');

  /// Starts a background run; returns its run id.
  Future<String> searchTopic(String id) async {
    final body = await _obj(_dio.post<dynamic>('/topics/$id/search'));
    return asString(body['runId']);
  }

  // Queries -------------------------------------------------------------

  Future<TopicQuery> createQuery({
    required String topicId,
    required String queryText,
    int priority = 1,
  }) async {
    final body = await _obj(_dio.post<dynamic>(
      '/topics/$topicId/queries',
      data: {'queryText': queryText, 'priority': priority},
    ));
    return TopicQuery.fromJson(body);
  }

  Future<TopicQuery> updateQuery({
    required String queryId,
    required String queryText,
    required int priority,
  }) async {
    final body = await _obj(_dio.put<dynamic>(
      '/queries/$queryId',
      data: {'queryText': queryText, 'priority': priority},
    ));
    return TopicQuery.fromJson(body);
  }

  Future<TopicQuery> toggleQuery({
    required String queryId,
    required bool isActive,
  }) async {
    final body = await _obj(_dio.patch<dynamic>(
      '/queries/$queryId/toggle',
      data: {'isActive': isActive},
    ));
    return TopicQuery.fromJson(body);
  }

  Future<void> deleteQuery(String queryId) =>
      _dio.delete<dynamic>('/queries/$queryId');

  // Videos --------------------------------------------------------------

  Future<VideosResponse> getVideos(VideoFilter filter, {int page = 1}) async {
    final body = await _obj(_dio.get<dynamic>(
      '/videos',
      queryParameters: filter.toQuery(page: page),
    ));
    return VideosResponse.fromJson(body);
  }

  Future<List<String>> getCategories() async {
    final list = await _list(_dio.get<dynamic>('/videos/categories'));
    return list.map((e) => e.toString()).toList();
  }

  Future<void> setCategory(
    String videoId, {
    required String parentCategory,
    String? subCategory,
  }) =>
      _dio.patch<dynamic>('/videos/$videoId/category', data: {
        'parentCategory': parentCategory,
        'subCategory': subCategory,
      });

  Future<void> setShort(String videoId, bool isShort) =>
      _dio.patch<dynamic>('/videos/$videoId/short', data: {'isShort': isShort});

  Future<void> deleteVideo(String videoId) =>
      _dio.delete<dynamic>('/videos/$videoId');

  // Feedback (thumbs + reason chips) -----------------------------------

  Future<List<ReasonInfo>> getFeedbackReasons() async {
    final body = await _obj(_dio.get<dynamic>('/feedback/reasons'));
    return asMapList(body['reasons']).map(ReasonInfo.fromJson).toList();
  }

  Future<FeedbackResult> submitFeedback(
    String videoId,
    FeedbackChoice choice, {
    String? topicId,
    String surface = 'mobile',
    double? watchedSeconds,
  }) async {
    final body = await _obj(_dio.post<dynamic>('/feedback', data: {
      'videoId': videoId,
      'verdict': choice.verdict,
      'reasons': choice.reasons,
      'note': ?choice.note,
      'topicId': ?topicId,
      'surface': surface,
      'watchedSeconds': ?watchedSeconds,
      'channelScope': choice.channelScope,
    }));
    return FeedbackResult.fromJson(body);
  }

  Future<void> removeFeedback(String videoId) =>
      _dio.delete<dynamic>('/feedback/$videoId');

  // Tuning (AI panel per topic) ------------------------------------------

  Future<TuningPanel> getTuning(String topicId) async =>
      TuningPanel.fromJson(await _obj(_dio.get<dynamic>('/topics/$topicId/tuning')));

  Future<TuningPanel> tuneNow(String topicId) async =>
      TuningPanel.fromJson(await _obj(_dio.post<dynamic>('/topics/$topicId/tuning/run')));

  Future<TuningPanel> markTuningReviewed(String topicId) async =>
      TuningPanel.fromJson(await _obj(_dio.post<dynamic>('/topics/$topicId/tuning/reviewed')));

  Future<void> decideSuggestion(String id, {required bool accept}) =>
      _dio.post<dynamic>('/suggestions/$id/${accept ? 'accept' : 'reject'}');

  Future<void> dismissPick(String topicId, String videoId) =>
      _dio.post<dynamic>('/topics/$topicId/better-picks/$videoId/dismiss');

  // Push ------------------------------------------------------------------

  Future<void> registerDevice(String token, String platform) =>
      _dio.post<dynamic>('/devices', data: {'token': token, 'platform': platform});

  Future<void> unregisterDevice(String token) =>
      _dio.delete<dynamic>('/devices/${Uri.encodeComponent(token)}');

  // Runs & stats --------------------------------------------------------

  Future<List<Run>> getRuns({int page = 1, int pageSize = 30, String? status}) async {
    final body = await _obj(_dio.get<dynamic>('/runs', queryParameters: {
      'page': page,
      'pageSize': pageSize,
      'status': ?status,
    }));
    return asMapList(body['data']).map(Run.fromJson).toList();
  }

  Future<Run> getRun(String id) async =>
      Run.fromJson(await _obj(_dio.get<dynamic>('/runs/$id')));

  Future<List<RunVideoDetail>> getRunVideos(String id) async {
    final body = await _obj(_dio.get<dynamic>('/runs/$id/videos'));
    return asMapList(body['videos']).map(RunVideoDetail.fromJson).toList();
  }

  Future<Stats> getStats() async =>
      Stats.fromJson(await _obj(_dio.get<dynamic>('/stats')));

  // Queue ---------------------------------------------------------------

  Future<List<QueueItem>> getQueue() async {
    final list = await _list(_dio.get<dynamic>('/queue'));
    return asMapList(list).map(QueueItem.fromJson).toList();
  }

  Future<QueueItem> addToQueue(String videoId) async => QueueItem.fromJson(
      await _obj(_dio.post<dynamic>('/queue', data: {'videoId': videoId})));

  Future<List<QueueItem>> reorderQueue(List<String> videoIds) async {
    final list = await _list(
        _dio.put<dynamic>('/queue/order', data: {'videoIds': videoIds}));
    return asMapList(list).map(QueueItem.fromJson).toList();
  }

  Future<void> removeFromQueue(String videoId) =>
      _dio.delete<dynamic>('/queue/$videoId');

  Future<void> clearQueue() => _dio.delete<dynamic>('/queue');

  Future<PlaylistResult> createPlaylist({String? title}) async =>
      PlaylistResult.fromJson(await _obj(_dio.post<dynamic>(
        '/queue/playlist',
        data: {if (title != null && title.isNotEmpty) 'title': title},
      )));

  // Blocks --------------------------------------------------------------

  Future<List<BlockEntry>> getBlocks() async {
    final list = await _list(_dio.get<dynamic>('/blocks'));
    return asMapList(list).map(BlockEntry.fromJson).toList();
  }

  Future<void> addBlock({
    required String type,
    required String id,
    String? title,
  }) =>
      _dio.post<dynamic>('/blocks',
          data: {'type': type, 'id': id, 'title': ?title});

  Future<void> removeBlock(String type, String id) =>
      _dio.delete<dynamic>('/blocks/$type/${Uri.encodeComponent(id)}');

  // Subscriptions -------------------------------------------------------

  Future<SubscriptionStatus> getSubscriptionStatus() async =>
      SubscriptionStatus.fromJson(
          await _obj(_dio.get<dynamic>('/subscriptions/status')));

  Future<String> connectSubscriptions() async {
    final body = await _obj(_dio.post<dynamic>('/subscriptions/connect'));
    return asString(body['authUrl']);
  }

  Future<String> runSubscriptions() async {
    final body = await _obj(_dio.post<dynamic>('/subscriptions/run'));
    return asString(body['runId']);
  }

  Future<void> unsubscribeChannel(String channelId) =>
      _dio.post<dynamic>('/channels/${Uri.encodeComponent(channelId)}/unsubscribe');

  // Digest --------------------------------------------------------------

  Future<Digest> getLatestDigest({String? source}) async =>
      Digest.fromJson(await _obj(_dio.get<dynamic>(
        '/digest/latest',
        queryParameters: {'source': ?source},
      )));
}
