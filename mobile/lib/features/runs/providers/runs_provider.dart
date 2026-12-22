import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:youtube_daily_digest/core/api/api_service.dart';
import 'package:youtube_daily_digest/features/runs/models/run.dart';

final runsProvider = FutureProvider.autoDispose<List<Run>>(
  (ref) => ref.watch(apiServiceProvider).getRuns(),
);

final runProvider = FutureProvider.autoDispose.family<Run, String>(
  (ref, id) => ref.watch(apiServiceProvider).getRun(id),
);

final runVideosProvider =
    FutureProvider.autoDispose.family<List<RunVideoDetail>, String>(
  (ref, id) => ref.watch(apiServiceProvider).getRunVideos(id),
);

final statsProvider = FutureProvider.autoDispose<Stats>(
  (ref) => ref.watch(apiServiceProvider).getStats(),
);
