import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:youtube_daily_digest/features/player/models/play_item.dart';
import 'package:youtube_daily_digest/features/player/providers/player_provider.dart';
import 'package:youtube_daily_digest/features/runs/models/run.dart';
import 'package:youtube_daily_digest/features/runs/providers/runs_provider.dart';
import 'package:youtube_daily_digest/features/videos/widgets/video_actions.dart';
import 'package:youtube_daily_digest/shared/theme.dart';
import 'package:youtube_daily_digest/shared/widgets/common.dart';

Color runStatusColor(Run r) =>
    r.isRunning ? kWarningYellow : (r.isSuccess ? kSuccessGreen : kDangerRed);

String formatDateTime(String iso) {
  final d = DateTime.tryParse(iso)?.toLocal();
  return d == null ? iso : DateFormat('MMM d, h:mm a').format(d);
}

class RunsScreen extends ConsumerWidget {
  const RunsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final runs = ref.watch(runsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Runs')),
      body: runs.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ErrorView(error: e, onRetry: () => ref.invalidate(runsProvider)),
        data: (list) => RefreshIndicator(
          onRefresh: () async => ref.refresh(runsProvider.future),
          child: list.isEmpty
              ? ListView(children: const [
                  SizedBox(height: 120),
                  EmptyView(icon: Icons.history, message: 'No runs yet.'),
                ])
              : ListView.separated(
                  padding: const EdgeInsets.only(bottom: 140),
                  itemCount: list.length,
                  separatorBuilder: (_, _) => const Divider(height: 1),
                  itemBuilder: (_, i) {
                    final r = list[i];
                    return ListTile(
                      leading: Icon(Icons.circle, size: 14, color: runStatusColor(r)),
                      title: Text(r.topicName ?? (r.source == 'subscription' ? 'Subscriptions' : 'Topic run')),
                      subtitle: Text(
                        '${formatDateTime(r.startedAt)} - ${r.discoveredCount} found, ${r.shortlistedCount} shortlisted'
                        '${r.ranker != null ? ' - ${r.ranker}' : ''}',
                      ),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => context.push('/more/runs/${r.id}'),
                    );
                  },
                ),
        ),
      ),
    );
  }
}

class RunDetailScreen extends ConsumerWidget {
  final String runId;

  const RunDetailScreen({super.key, required this.runId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final run = ref.watch(runProvider(runId));
    final videos = ref.watch(runVideosProvider(runId));
    return Scaffold(
      appBar: AppBar(title: const Text('Run')),
      body: ListView(
        padding: const EdgeInsets.only(bottom: 140),
        children: [
          run.when(
            loading: () => const LinearProgressIndicator(),
            error: (e, _) => ErrorView(error: e),
            data: (r) => Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(r.topicName ?? 'Subscriptions', style: Theme.of(context).textTheme.titleLarge),
                  const SizedBox(height: 4),
                  Text('Status: ${r.status}', style: TextStyle(color: runStatusColor(r))),
                  Text('Started ${formatDateTime(r.startedAt)}'),
                  if (r.finishedAt != null) Text('Finished ${formatDateTime(r.finishedAt!)}'),
                  Text('${r.discoveredCount} discovered - ${r.shortlistedCount} shortlisted - ${r.emailedCount} in digest'),
                  if (r.ranker != null) Text('Ranker: ${r.ranker}${r.rankerNote != null ? ' (${r.rankerNote})' : ''}'),
                  if (r.error != null) Text(r.error!, style: const TextStyle(color: kDangerRed)),
                ],
              ),
            ),
          ),
          const Divider(),
          videos.when(
            loading: () => const Padding(
              padding: EdgeInsets.all(24),
              child: Center(child: CircularProgressIndicator()),
            ),
            error: (e, _) => ErrorView(error: e, onRetry: () => ref.invalidate(runVideosProvider(runId))),
            data: (list) => Column(
              children: [
                for (final d in list)
                  ListTile(
                    isThreeLine: true,
                    title: Text(d.video.title, maxLines: 2, overflow: TextOverflow.ellipsis),
                    subtitle: Text(
                      '${d.video.channelTitle ?? ''}\nScore ${d.finalScore.toStringAsFixed(1)}'
                      '${d.reason != null ? ' - ${d.reason}' : ''}',
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                    ),
                    trailing: d.includedInEmail ? const Icon(Icons.mark_email_read_outlined, size: 18) : null,
                    onTap: () => ref.read(playerProvider.notifier).play(PlayItem.fromVideo(d.video)),
                    onLongPress: () => showVideoActions(context, ref, PlayItem.fromVideo(d.video)),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
