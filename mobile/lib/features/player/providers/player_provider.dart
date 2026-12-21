import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:youtube_daily_digest/features/player/models/play_item.dart';
import 'package:youtube_daily_digest/features/queue/logic/playback_list.dart';
import 'package:youtube_daily_digest/features/queue/models/queue_item.dart';
import 'package:youtube_daily_digest/features/queue/providers/queue_provider.dart';
import 'package:youtube_player_iframe/youtube_player_iframe.dart';

class PlayerUiState {
  final PlaybackList list;
  final bool expanded;
  final bool playing;
  final String? error;

  const PlayerUiState({
    this.list = PlaybackList.empty,
    this.expanded = false,
    this.playing = false,
    this.error,
  });

  PlayItem? get current => list.current;
  bool get active => list.current != null;

  PlayerUiState copyWith({
    PlaybackList? list,
    bool? expanded,
    bool? playing,
    String? error,
    bool clearError = false,
  }) =>
      PlayerUiState(
        list: list ?? this.list,
        expanded: expanded ?? this.expanded,
        playing: playing ?? this.playing,
        error: clearError ? null : (error ?? this.error),
      );
}

/// Owns the single [YoutubePlayerController] (official YouTube IFrame Player
/// API) and the playback order. Auto-advances to the next item on `ended`.
class PlayerNotifier extends Notifier<PlayerUiState> {
  YoutubePlayerController? _controller;
  StreamSubscription<YoutubePlayerValue>? _sub;
  PlayerState? _lastState;

  YoutubePlayerController? get controller => _controller;

  @override
  PlayerUiState build() {
    ref.onDispose(() {
      _sub?.cancel();
      _controller?.close();
    });
    // Keep the playback order in step with the server queue (reorder/remove).
    ref.listen(queueProvider, (prev, next) {
      final queue = next.valueOrNull;
      if (queue == null || !state.active) return;
      final items = queue.map(PlayItem.fromQueue).toList();
      state = state.copyWith(list: state.list.syncWithQueue(items));
    });
    return const PlayerUiState();
  }

  List<PlayItem> get _queueItems =>
      (ref.read(queueProvider).valueOrNull ?? const <QueueItem>[])
          .map(PlayItem.fromQueue)
          .toList();

  /// Plays [item] now; the server queue continues after it.
  void play(PlayItem item, {bool expand = true}) {
    final list = PlaybackList.startWith(item, _queueItems);
    state = state.copyWith(
      list: list,
      expanded: expand ? true : state.expanded,
      playing: true,
      clearError: true,
    );
    _load(item);
  }

  /// Plays the whole queue from the top (or from [startVideoId]).
  void playQueue({String? startVideoId}) {
    final items = _queueItems;
    if (items.isEmpty) return;
    var list = PlaybackList(items: items, index: 0);
    if (startVideoId != null) {
      final i = items.indexWhere((e) => e.videoId == startVideoId);
      if (i >= 0) list = list.jumpTo(i);
    }
    state = state.copyWith(list: list, expanded: true, playing: true, clearError: true);
    _load(list.current!);
  }

  void next() {
    if (!state.list.hasNext) return;
    final list = state.list.next();
    state = state.copyWith(list: list, playing: true, clearError: true);
    _load(list.current!);
  }

  void previous() {
    if (!state.list.hasPrevious) return;
    final list = state.list.previous();
    state = state.copyWith(list: list, playing: true, clearError: true);
    _load(list.current!);
  }

  void jumpTo(int index) {
    final list = state.list.jumpTo(index);
    final cur = list.current;
    if (cur == null) return;
    state = state.copyWith(list: list, playing: true, clearError: true);
    _load(cur);
  }

  void togglePlay() {
    final c = _controller;
    if (c == null) return;
    if (state.playing) {
      c.pauseVideo();
    } else {
      c.playVideo();
    }
  }

  void expand() => state = state.copyWith(expanded: true);
  void collapse() => state = state.copyWith(expanded: false);

  /// Stops playback and hides the mini player.
  void close() {
    _controller?.pauseVideo();
    state = const PlayerUiState();
  }

  void _load(PlayItem item) {
    final existing = _controller;
    if (existing == null) {
      final c = YoutubePlayerController.fromVideoId(
        videoId: item.videoId,
        autoPlay: true,
        params: const YoutubePlayerParams(
          showControls: true,
          showFullscreenButton: false,
          strictRelatedVideos: true,
          playsInline: true,
        ),
      );
      _controller = c;
      _sub = c.stream.listen(_onValue);
    } else {
      existing.loadVideoById(videoId: item.videoId);
    }
  }

  void _onValue(YoutubePlayerValue v) {
    final prev = _lastState;
    _lastState = v.playerState;

    final playing = v.playerState == PlayerState.playing ||
        v.playerState == PlayerState.buffering;
    if (playing != state.playing && state.active) {
      state = state.copyWith(playing: playing);
    }

    if (v.hasError && state.error == null && state.active) {
      state = state.copyWith(error: 'This video cannot be played in the app.');
      return;
    }

    if (v.playerState == PlayerState.ended && prev != PlayerState.ended) {
      onEnded();
    }
  }

  /// Auto-advance, like the web player. Public for tests.
  void onEnded() {
    if (state.list.hasNext) next();
  }
}

final playerProvider =
    NotifierProvider<PlayerNotifier, PlayerUiState>(PlayerNotifier.new);
