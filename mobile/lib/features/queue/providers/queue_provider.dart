import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:youtube_daily_digest/core/api/api_service.dart';
import 'package:youtube_daily_digest/features/queue/logic/playback_list.dart';
import 'package:youtube_daily_digest/features/queue/models/queue_item.dart';

class QueueNotifier extends AsyncNotifier<List<QueueItem>> {
  @override
  Future<List<QueueItem>> build() => ref.read(apiServiceProvider).getQueue();

  Future<void> refresh() async {
    state = await AsyncValue.guard(() => ref.read(apiServiceProvider).getQueue());
  }

  bool contains(String videoId) =>
      state.valueOrNull?.any((q) => q.videoId == videoId) ?? false;

  Future<void> add(String videoId) async {
    final item = await ref.read(apiServiceProvider).addToQueue(videoId);
    final current = state.valueOrNull ?? const [];
    if (current.any((q) => q.videoId == item.videoId)) return;
    state = AsyncData([...current, item]);
  }

  Future<void> remove(String videoId) async {
    final before = state.valueOrNull ?? const [];
    state = AsyncData(before.where((q) => q.videoId != videoId).toList());
    try {
      await ref.read(apiServiceProvider).removeFromQueue(videoId);
    } on Object {
      state = AsyncData(before);
      rethrow;
    }
  }

  Future<void> clear() async {
    final before = state.valueOrNull ?? const [];
    state = const AsyncData([]);
    try {
      await ref.read(apiServiceProvider).clearQueue();
    } on Object {
      state = AsyncData(before);
      rethrow;
    }
  }

  /// Optimistically reorders (ReorderableListView indices) then persists with
  /// `PUT /v1/queue/order`; rolls back when the call fails.
  Future<void> reorder(int oldIndex, int newIndex) async {
    final before = state.valueOrNull ?? const [];
    final moved = reorderList(before, oldIndex, newIndex);
    state = AsyncData(moved);
    try {
      final saved = await ref
          .read(apiServiceProvider)
          .reorderQueue(moved.map((q) => q.videoId).toList());
      if (saved.isNotEmpty) state = AsyncData(saved);
    } on Object {
      state = AsyncData(before);
      rethrow;
    }
  }
}

final queueProvider =
    AsyncNotifierProvider<QueueNotifier, List<QueueItem>>(QueueNotifier.new);

/// Video ids currently queued, for "In queue" badges.
final queuedIdsProvider = Provider<Set<String>>((ref) {
  final q = ref.watch(queueProvider).valueOrNull ?? const [];
  return q.map((e) => e.videoId).toSet();
});
