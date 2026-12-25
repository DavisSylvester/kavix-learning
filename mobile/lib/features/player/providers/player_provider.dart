import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:kavix_learning/features/feedback/logic/early_exit.dart';
import 'package:kavix_learning/features/feedback/models/early_exit.dart';
import 'package:kavix_learning/features/player/models/play_item.dart';
import 'package:kavix_learning/features/queue/logic/playback_list.dart';
import 'package:kavix_learning/features/queue/models/queue_item.dart';
import 'package:kavix_learning/features/queue/providers/queue_provider.dart';
import 'package:youtube_player_iframe/youtube_player_iframe.dart';

class PlayerUiState {
  final PlaybackList list;
  final bool expanded;
  final bool playing;
  final String? error;

  /// Whole seconds played in the current video, and its length (0 until known).
  final int positionSeconds;
  final int durationSeconds;

  const PlayerUiState({
    this.list = PlaybackList.empty,
    this.expanded = false,
    this.playing = false,
    this.error,
    this.positionSeconds = 0,
    this.durationSeconds = 0,
  });

  PlayItem? get current => list.current;
  bool get active => list.current != null;

  PlayerUiState copyWith({
    PlaybackList? list,
    bool? expanded,
    bool? playing,
    String? error,
    bool clearError = false,
    int? positionSeconds,
    int? durationSeconds,
  }) =>
      PlayerUiState(
        list: list ?? this.list,
        expanded: expanded ?? this.expanded,
        playing: playing ?? this.playing,
        error: clearError ? null : (error ?? this.error),
        positionSeconds: positionSeconds ?? this.positionSeconds,
        durationSeconds: durationSeconds ?? this.durationSeconds,
      );
}

/// Owns the single [YoutubePlayerController] (official YouTube IFrame Player
/// API) and the playback order. Auto-advances to the next item on `ended`.
class PlayerNotifier extends Notifier<PlayerUiState> {
  YoutubePlayerController? _controller;
  StreamSubscription<YoutubePlayerValue>? _sub;
  StreamSubscription<YoutubeVideoState>? _posSub;
  PlayerState? _lastState;
  double _position = 0;
  double _duration = 0;

  /// Videos the user already gave a verdict on (no early-exit prompt for them).
  final Set<String> _judged = {};

  void markJudged(String videoId) => _judged.add(videoId);

  YoutubePlayerController? get controller => _controller;

  @override
  PlayerUiState build() {
    ref.onDispose(() {
      _sub?.cancel();
      _posSub?.cancel();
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
    if (state.current?.videoId != item.videoId) _leaving();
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
    _leaving();
    final list = state.list.next();
    state = state.copyWith(list: list, playing: true, clearError: true);
    _load(list.current!);
  }

  void previous() {
    if (!state.list.hasPrevious) return;
    _leaving();
    final list = state.list.previous();
    state = state.copyWith(list: list, playing: true, clearError: true);
    _load(list.current!);
  }

  void jumpTo(int index) {
    final list = state.list.jumpTo(index);
    final cur = list.current;
    if (cur == null) return;
    if (cur.videoId != state.current?.videoId) _leaving();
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
    _leaving();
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
      _posSub = c.videoStateStream.listen(_onPosition);
    } else {
      existing.loadVideoById(videoId: item.videoId);
    }
    _position = 0;
    _duration = 0;
    state = state.copyWith(positionSeconds: 0, durationSeconds: 0);
  }

  /// Tracks the play position; the UI only rebuilds when the whole second changes.
  void _onPosition(YoutubeVideoState v) {
    _position = v.position.inMilliseconds / 1000;
    final whole = _position.floor();
    if (whole != state.positionSeconds && state.active) {
      state = state.copyWith(positionSeconds: whole);
    }
  }

  void _onValue(YoutubePlayerValue v) {
    final secs = v.metaData.duration.inMilliseconds / 1000;
    if (secs > 0) {
      _duration = secs;
      if (secs.round() != state.durationSeconds && state.active) {
        state = state.copyWith(durationSeconds: secs.round());
      }
    }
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
    _position = _duration; // watched to the end: no early-exit prompt
    if (state.list.hasNext) next();
  }

  /// Called before leaving the current video: asks for feedback if it was left early.
  void _leaving() {
    final item = state.current;
    if (item == null) return;
    if (shouldPromptEarlyExit(
      watchedSeconds: _position,
      durationSeconds: _duration,
      alreadyJudged: _judged.contains(item.videoId),
    )) {
      _judged.add(item.videoId);
      ref.read(earlyExitProvider.notifier).state = EarlyExit(item, _position);
    }
  }
}

final playerProvider =
    NotifierProvider<PlayerNotifier, PlayerUiState>(PlayerNotifier.new);

/// The latest video left early (the overlay shows the feedback sheet, then clears it).
final earlyExitProvider = StateProvider<EarlyExit?>((ref) => null);
