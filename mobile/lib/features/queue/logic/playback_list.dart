import 'package:youtube_daily_digest/features/player/models/play_item.dart';

/// Pure, immutable playback order + cursor. All queue/auto-advance rules live
/// here so they can be unit tested without a player or network.
class PlaybackList {
  final List<PlayItem> items;
  final int index;

  const PlaybackList({this.items = const [], this.index = -1});

  static const PlaybackList empty = PlaybackList();

  PlayItem? get current =>
      index >= 0 && index < items.length ? items[index] : null;

  bool get hasNext => index + 1 < items.length;
  bool get hasPrevious => index > 0;

  PlayItem? get nextItem => hasNext ? items[index + 1] : null;

  /// Cursor moves to the next item; stays put (and returns itself) at the end.
  PlaybackList next() =>
      hasNext ? PlaybackList(items: items, index: index + 1) : this;

  PlaybackList previous() =>
      hasPrevious ? PlaybackList(items: items, index: index - 1) : this;

  PlaybackList jumpTo(int i) {
    if (i < 0 || i >= items.length) return this;
    return PlaybackList(items: items, index: i);
  }

  /// Builds the list to play when [start] is chosen. When [start] is in the
  /// server [queue], the queue is played from that position. Otherwise it is
  /// played first and followed by the whole queue.
  static PlaybackList startWith(PlayItem start, List<PlayItem> queue) {
    final i = queue.indexWhere((q) => q.videoId == start.videoId);
    if (i >= 0) return PlaybackList(items: List.of(queue), index: i);
    return PlaybackList(items: [start, ...queue], index: 0);
  }

  /// Re-aligns with a changed server queue while keeping the current video.
  /// A current video that is no longer in the queue stays at the head.
  PlaybackList syncWithQueue(List<PlayItem> queue) {
    final cur = current;
    if (cur == null) return PlaybackList(items: List.of(queue), index: -1);
    final i = queue.indexWhere((q) => q.videoId == cur.videoId);
    if (i >= 0) return PlaybackList(items: List.of(queue), index: i);
    return PlaybackList(items: [cur, ...queue], index: 0);
  }

  /// Moves [oldIndex] to the final position [newIndex] (see [reorderList]),
  /// keeping the cursor on the same video.
  PlaybackList reorder(int oldIndex, int newIndex) {
    final moved = reorderList(items, oldIndex, newIndex);
    final cur = current;
    final idx = cur == null ? -1 : moved.indexWhere((e) => e.videoId == cur.videoId);
    return PlaybackList(items: moved, index: idx);
  }

  PlaybackList remove(String videoId) {
    final cur = current;
    final kept = items.where((e) => e.videoId != videoId).toList();
    if (cur == null) return PlaybackList(items: kept, index: -1);
    if (cur.videoId == videoId) {
      // Removing what is playing: the following item slides into the slot.
      final i = index.clamp(0, kept.isEmpty ? 0 : kept.length - 1);
      return PlaybackList(items: kept, index: kept.isEmpty ? -1 : i);
    }
    return PlaybackList(
      items: kept,
      index: kept.indexWhere((e) => e.videoId == cur.videoId),
    );
  }
}

/// Moves one element using `ReorderableListView.onReorderItem` semantics:
/// [newIndex] is already the final position (adjusted for the removal).
List<T> reorderList<T>(List<T> list, int oldIndex, int newIndex) {
  final copy = List<T>.of(list);
  if (oldIndex < 0 || oldIndex >= copy.length) return copy;
  final target = newIndex.clamp(0, copy.length - 1);
  final item = copy.removeAt(oldIndex);
  copy.insert(target, item);
  return copy;
}
