import 'package:youtube_daily_digest/features/runs/models/run.dart';

typedef RunFetcher = Future<Run> Function(String runId);

/// Polls `GET /v1/runs/:id` until the run is no longer `running`.
///
/// [onProgress] receives every poll result. [delay] is injectable so tests do
/// not wait. Gives up (returning the last run) after [maxPolls].
Future<Run> pollRun(
  RunFetcher fetch,
  String runId, {
  void Function(Run run)? onProgress,
  Duration interval = const Duration(seconds: 3),
  int maxPolls = 200,
  Future<void> Function(Duration)? delay,
}) async {
  final wait = delay ?? (Duration d) => Future<void>.delayed(d);
  Run? last;
  for (var i = 0; i < maxPolls; i++) {
    last = await fetch(runId);
    onProgress?.call(last);
    if (!last.isRunning) return last;
    await wait(interval);
  }
  return last!;
}
