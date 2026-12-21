import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:youtube_daily_digest/core/api/api_service.dart';
import 'package:youtube_daily_digest/features/runs/logic/run_poller.dart';
import 'package:youtube_daily_digest/features/runs/models/run.dart';
import 'package:youtube_daily_digest/features/topics/models/topic.dart';

/// topicId -> latest polled run while a "Search now" is in flight.
final searchProgressProvider =
    StateProvider<Map<String, Run>>((ref) => const {});

class TopicsNotifier extends AsyncNotifier<List<Topic>> {
  @override
  Future<List<Topic>> build() => ref.read(apiServiceProvider).getTopics();

  Future<void> refresh() async {
    state = await AsyncValue.guard(() => ref.read(apiServiceProvider).getTopics());
  }

  void _mapTopic(String id, Topic Function(Topic) fn) {
    state = state.whenData((l) => l.map((t) => t.id == id ? fn(t) : t).toList());
  }

  Future<void> addTopic(String name, {int? maxAgeDays}) async {
    final t = await ref
        .read(apiServiceProvider)
        .createTopic(name, maxAgeDays: maxAgeDays);
    state = state.whenData((l) => [...l, t]);
  }

  Future<void> updateTopic(
    String id, {
    String? name,
    bool? isActive,
    int? maxAgeDays,
    bool clearMaxAge = false,
  }) async {
    final t = await ref.read(apiServiceProvider).updateTopic(
          id,
          name: name,
          isActive: isActive,
          maxAgeDays: maxAgeDays,
          clearMaxAge: clearMaxAge,
        );
    // PATCH returns a plain Topic (no stats): keep the existing counts.
    _mapTopic(
      id,
      (old) => Topic(
        id: t.id,
        name: t.name,
        slug: t.slug,
        isActive: t.isActive,
        maxAgeDays: t.maxAgeDays,
        createdAt: t.createdAt,
        videoCount: old.videoCount,
        lastRun: old.lastRun,
        queries: t.queries.isEmpty ? old.queries : t.queries,
      ),
    );
  }

  Future<void> deleteTopic(String id) async {
    await ref.read(apiServiceProvider).deleteTopic(id);
    state = state.whenData((l) => l.where((t) => t.id != id).toList());
  }

  /// Starts a search and polls the run until it finishes. Returns the final run.
  Future<Run> searchNow(String topicId) async {
    final api = ref.read(apiServiceProvider);
    final runId = await api.searchTopic(topicId);
    void put(Run r) => ref.read(searchProgressProvider.notifier).update(
          (m) => {...m, topicId: r},
        );
    try {
      final run = await pollRun(api.getRun, runId, onProgress: put);
      return run;
    } finally {
      ref.read(searchProgressProvider.notifier).update(
            (m) => Map.of(m)..remove(topicId),
          );
      await refresh();
    }
  }

  Future<void> addQuery({
    required String topicId,
    required String queryText,
    required int priority,
  }) async {
    final q = await ref.read(apiServiceProvider).createQuery(
          topicId: topicId,
          queryText: queryText,
          priority: priority,
        );
    _mapTopic(topicId, (t) => t.copyWith(queries: [...t.queries, q]));
  }

  Future<void> updateQuery({
    required String topicId,
    required String queryId,
    required String queryText,
    required int priority,
  }) async {
    final q = await ref.read(apiServiceProvider).updateQuery(
          queryId: queryId,
          queryText: queryText,
          priority: priority,
        );
    _mapTopic(
      topicId,
      (t) => t.copyWith(
        queries: t.queries.map((e) => e.id == queryId ? q : e).toList(),
      ),
    );
  }

  Future<void> toggleQuery({
    required String topicId,
    required String queryId,
    required bool isActive,
  }) async {
    final q = await ref
        .read(apiServiceProvider)
        .toggleQuery(queryId: queryId, isActive: isActive);
    _mapTopic(
      topicId,
      (t) => t.copyWith(
        queries: t.queries.map((e) => e.id == queryId ? q : e).toList(),
      ),
    );
  }

  Future<void> deleteQuery({
    required String topicId,
    required String queryId,
  }) async {
    await ref.read(apiServiceProvider).deleteQuery(queryId);
    _mapTopic(
      topicId,
      (t) => t.copyWith(
        queries: t.queries.where((e) => e.id != queryId).toList(),
      ),
    );
  }
}

final topicsProvider =
    AsyncNotifierProvider<TopicsNotifier, List<Topic>>(TopicsNotifier.new);
