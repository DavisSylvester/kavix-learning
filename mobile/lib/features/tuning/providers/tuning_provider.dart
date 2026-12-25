import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:kavix_learning/core/api/api_service.dart';
import 'package:kavix_learning/features/tuning/models/tuning_panel.dart';

/// The server tunes ~2 minutes after the last verdict; reload the panel a little after that.
const Duration kRefreshAfterDislike = Duration(seconds: 150);

final tuningPanelProvider = FutureProvider.autoDispose.family<TuningPanel, String>(
  (ref, topicId) => ref.read(apiServiceProvider).getTuning(topicId),
);

/// Topics with refined picks on their way (after a dislike); reloads their panel when due.
class PicksRefreshNotifier extends Notifier<Set<String>> {
  final Map<String, Timer> _timers = {};

  @override
  Set<String> build() {
    ref.onDispose(() {
      for (final t in _timers.values) {
        t.cancel();
      }
    });
    return const {};
  }

  void dislikeSent(String topicId) {
    _timers[topicId]?.cancel();
    state = {...state, topicId};
    _timers[topicId] = Timer(kRefreshAfterDislike, () {
      _timers.remove(topicId);
      state = {...state}..remove(topicId);
      ref.invalidate(tuningPanelProvider(topicId));
    });
  }
}

final picksRefreshProvider = NotifierProvider<PicksRefreshNotifier, Set<String>>(PicksRefreshNotifier.new);
