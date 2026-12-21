import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:youtube_daily_digest/core/api/api_client.dart';
import 'package:youtube_daily_digest/core/api/api_service.dart';
import 'package:youtube_daily_digest/features/player/providers/player_provider.dart';
import 'package:youtube_daily_digest/features/queue/providers/queue_provider.dart';
import 'package:youtube_daily_digest/shared/theme.dart';
import 'package:youtube_daily_digest/shared/widgets/common.dart';

class QueueScreen extends ConsumerWidget {
  const QueueScreen({super.key});

  Future<void> _createPlaylist(BuildContext context, WidgetRef ref) async {
    try {
      final res = await ref.read(apiServiceProvider).createPlaylist(title: 'YouTube Daily Digest queue');
      if (!context.mounted) return;
      showMessage(context, 'Playlist created with ${res.added} videos');
      if (res.url.isNotEmpty) {
        await launchUrl(Uri.parse(res.url), mode: LaunchMode.externalApplication);
      }
    } on Object catch (e) {
      if (!context.mounted) return;
      showMessage(
        context,
        statusOf(e) == 409
            ? 'YouTube is not connected. Connect it from More > Subscriptions (or on the web), then try again.'
            : describeError(e),
      );
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final queue = ref.watch(queueProvider);
    final playingId = ref.watch(playerProvider.select((s) => s.current?.videoId));
    final notifier = ref.read(queueProvider.notifier);
    final items = queue.valueOrNull ?? const [];

    return Scaffold(
      appBar: AppBar(
        title: const Text('Queue'),
        actions: [
          const ServerStatusChip(),
          PopupMenuButton<String>(
            onSelected: (v) async {
              if (v == 'playlist') {
                await _createPlaylist(context, ref);
              } else if (v == 'clear') {
                final ok = await confirmDialog(
                  context,
                  title: 'Clear queue?',
                  message: 'Remove all ${items.length} videos from the queue?',
                  confirmLabel: 'Clear',
                );
                if (ok && context.mounted) await runGuarded(context, notifier.clear);
              }
            },
            itemBuilder: (_) => [
              PopupMenuItem(
                value: 'playlist',
                enabled: items.isNotEmpty,
                child: const Text('Create YouTube playlist'),
              ),
              PopupMenuItem(
                value: 'clear',
                enabled: items.isNotEmpty,
                child: const Text('Clear queue'),
              ),
            ],
          ),
        ],
      ),
      floatingActionButton: items.isEmpty
          ? null
          : FloatingActionButton.extended(
              onPressed: () => ref.read(playerProvider.notifier).playQueue(),
              icon: const Icon(Icons.play_arrow),
              label: const Text('Play all'),
            ),
      body: queue.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ErrorView(error: e, onRetry: () => ref.invalidate(queueProvider)),
        data: (list) {
          if (list.isEmpty) {
            return RefreshIndicator(
              onRefresh: notifier.refresh,
              child: ListView(children: const [
                SizedBox(height: 120),
                EmptyView(
                  icon: Icons.queue_music,
                  message: 'Your queue is empty. Add videos from the Videos tab.',
                ),
              ]),
            );
          }
          return RefreshIndicator(
            onRefresh: notifier.refresh,
            child: ReorderableListView.builder(
              padding: const EdgeInsets.only(bottom: 160),
              itemCount: list.length,
              onReorderItem: (o, n) => runGuarded(context, () => notifier.reorder(o, n)),
              itemBuilder: (context, i) {
                final q = list[i];
                return ListTile(
                  key: ValueKey(q.videoId),
                  tileColor: playingId == q.videoId ? kPrimaryRed.withValues(alpha: 0.08) : null,
                  leading: ClipRRect(
                    borderRadius: BorderRadius.circular(4),
                    child: SizedBox(
                      width: 80,
                      height: 45,
                      child: CachedNetworkImage(
                        imageUrl: q.thumbnail,
                        fit: BoxFit.cover,
                        errorWidget: (_, _, _) => const ColoredBox(color: Colors.black12),
                      ),
                    ),
                  ),
                  title: Text(q.title, maxLines: 2, overflow: TextOverflow.ellipsis),
                  subtitle: Text(q.channelTitle ?? '', maxLines: 1, overflow: TextOverflow.ellipsis),
                  onTap: () => ref.read(playerProvider.notifier).playQueue(startVideoId: q.videoId),
                  trailing: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      IconButton(
                        icon: const Icon(Icons.close),
                        tooltip: 'Remove',
                        onPressed: () => runGuarded(context, () => notifier.remove(q.videoId)),
                      ),
                      ReorderableDragStartListener(
                        index: i,
                        child: const Icon(Icons.drag_handle),
                      ),
                    ],
                  ),
                );
              },
            ),
          );
        },
      ),
    );
  }
}
