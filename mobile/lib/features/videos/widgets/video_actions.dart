import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:youtube_daily_digest/core/api/api_client.dart';
import 'package:youtube_daily_digest/core/api/api_service.dart';
import 'package:youtube_daily_digest/features/player/models/play_item.dart';
import 'package:youtube_daily_digest/features/player/providers/player_provider.dart';
import 'package:youtube_daily_digest/features/queue/providers/queue_provider.dart';
import 'package:youtube_daily_digest/features/videos/models/video.dart';
import 'package:youtube_daily_digest/features/videos/providers/videos_provider.dart';
import 'package:youtube_daily_digest/shared/widgets/common.dart';

Future<void> openInYouTube(BuildContext context, PlayItem item) async {
  final ok = await launchUrl(
    Uri.parse(item.youtubeUrl),
    mode: LaunchMode.externalApplication,
  );
  if (!ok && context.mounted) showMessage(context, 'Could not open YouTube.');
}

Future<void> rateVideo(BuildContext context, WidgetRef ref, PlayItem item) async {
  final rating = await showDialog<int>(
    context: context,
    builder: (ctx) => SimpleDialog(
      title: const Text('Rate this video'),
      children: [
        for (var i = 1; i <= 5; i++)
          SimpleDialogOption(
            onPressed: () => Navigator.pop(ctx, i),
            child: Row(children: [StarRating(value: i), const SizedBox(width: 8), Text('$i')]),
          ),
      ],
    ),
  );
  if (rating == null || !context.mounted) return;
  final ok = await runGuarded(
    context,
    () => ref.read(apiServiceProvider).rateVideo(item.videoId, rating),
    success: 'Rated $rating/5',
  );
  if (ok) {
    ref.read(videosProvider.notifier).patchLocal(item.videoId, (v) => v.copyWith(rating: rating));
  }
}

Future<void> addToQueue(BuildContext context, WidgetRef ref, PlayItem item) async {
  await runGuarded(
    context,
    () => ref.read(queueProvider.notifier).add(item.videoId),
    success: 'Added to queue',
  );
}

Future<void> recategorize(BuildContext context, WidgetRef ref, PlayItem item) async {
  final categories = await ref.read(categoriesProvider.future).catchError((_) => <String>[]);
  if (!context.mounted) return;
  final parent = TextEditingController();
  final sub = TextEditingController();
  final result = await showDialog<(String, String?)>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: const Text('Recategorize'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (categories.isNotEmpty)
            Wrap(
              spacing: 6,
              children: [
                for (final c in categories)
                  ActionChip(label: Text(c), onPressed: () => parent.text = c),
              ],
            ),
          const SizedBox(height: 8),
          TextField(
            controller: parent,
            decoration: const InputDecoration(labelText: 'Category'),
          ),
          const SizedBox(height: 8),
          TextField(
            controller: sub,
            decoration: const InputDecoration(labelText: 'Sub-category (optional)'),
          ),
        ],
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        FilledButton(
          onPressed: () {
            final p = parent.text.trim();
            if (p.isEmpty) return;
            final s = sub.text.trim();
            Navigator.pop(ctx, (p, s.isEmpty ? null : s));
          },
          child: const Text('Save'),
        ),
      ],
    ),
  );
  if (result == null || !context.mounted) return;
  final ok = await runGuarded(
    context,
    () => ref.read(apiServiceProvider).setCategory(
          item.videoId,
          parentCategory: result.$1,
          subCategory: result.$2,
        ),
    success: 'Category updated',
  );
  if (ok) {
    ref.read(videosProvider.notifier).patchLocal(
          item.videoId,
          (v) => Video(
            videoId: v.videoId,
            title: v.title,
            description: v.description,
            channelId: v.channelId,
            channelTitle: v.channelTitle,
            publishedAt: v.publishedAt,
            url: v.url,
            thumbnailUrl: v.thumbnailUrl,
            firstSeenAt: v.firstSeenAt,
            isShort: v.isShort,
            defaultLanguage: v.defaultLanguage,
            source: v.source,
            parentCategory: result.$1,
            subCategory: result.$2,
            rating: v.rating,
          ),
        );
  }
}

Future<void> toggleShort(
  BuildContext context,
  WidgetRef ref,
  PlayItem item,
  bool isShort,
) async {
  final ok = await runGuarded(
    context,
    () => ref.read(apiServiceProvider).setShort(item.videoId, isShort),
    success: isShort ? 'Marked as Short' : 'Unmarked as Short',
  );
  if (ok) {
    ref.read(videosProvider.notifier).patchLocal(item.videoId, (v) => v.copyWith(isShort: isShort));
  }
}

Future<void> blockVideo(BuildContext context, WidgetRef ref, PlayItem item) async {
  if (!await confirmDialog(
    context,
    title: 'Block video?',
    message: 'It will be hidden everywhere. You can unblock it in Manage.',
    confirmLabel: 'Block',
  )) {
    return;
  }
  if (!context.mounted) return;
  final ok = await runGuarded(
    context,
    () => ref.read(apiServiceProvider).addBlock(type: 'video', id: item.videoId, title: item.title),
    success: 'Video blocked',
  );
  if (ok) {
    ref.read(videosProvider.notifier).removeLocal(item.videoId);
    ref.invalidate(queueProvider);
  }
}

Future<void> blockChannel(BuildContext context, WidgetRef ref, PlayItem item) async {
  final id = item.channelId;
  if (id == null) {
    showMessage(context, 'This video has no channel id.');
    return;
  }
  if (!await confirmDialog(
    context,
    title: 'Block channel?',
    message: 'All videos from ${item.channelTitle ?? 'this channel'} will be hidden.',
    confirmLabel: 'Block',
  )) {
    return;
  }
  if (!context.mounted) return;
  final ok = await runGuarded(
    context,
    () => ref.read(apiServiceProvider).addBlock(type: 'channel', id: id, title: item.channelTitle),
    success: 'Channel blocked',
  );
  if (ok) {
    ref.read(videosProvider.notifier).removeChannelLocal(id);
    ref.invalidate(queueProvider);
  }
}

Future<void> unsubscribeChannel(BuildContext context, WidgetRef ref, PlayItem item) async {
  final id = item.channelId;
  if (id == null) {
    showMessage(context, 'This video has no channel id.');
    return;
  }
  if (!await confirmDialog(
    context,
    title: 'Unsubscribe?',
    message: 'Unsubscribe from ${item.channelTitle ?? 'this channel'} on YouTube?',
    confirmLabel: 'Unsubscribe',
  )) {
    return;
  }
  if (!context.mounted) return;
  try {
    await ref.read(apiServiceProvider).unsubscribeChannel(id);
    if (context.mounted) showMessage(context, 'Unsubscribed');
  } on Object catch (e) {
    if (!context.mounted) return;
    showMessage(
      context,
      statusOf(e) == 409
          ? 'YouTube is not connected. Connect it in Subscriptions first.'
          : describeError(e),
    );
  }
}

Future<void> deleteVideo(BuildContext context, WidgetRef ref, PlayItem item) async {
  if (!await confirmDialog(
    context,
    title: 'Delete video?',
    message: 'Removes it from the database and queues.',
    confirmLabel: 'Delete',
  )) {
    return;
  }
  if (!context.mounted) return;
  final ok = await runGuarded(
    context,
    () => ref.read(apiServiceProvider).deleteVideo(item.videoId),
    success: 'Video deleted',
  );
  if (ok) {
    ref.read(videosProvider.notifier).removeLocal(item.videoId);
    ref.invalidate(queueProvider);
  }
}

/// Bottom-sheet menu with every per-video action. [video] (when known) lets the
/// sheet show the right Short toggle label.
Future<void> showVideoActions(
  BuildContext context,
  WidgetRef ref,
  PlayItem item, {
  bool? isShort,
  bool fromPlayer = false,
}) {
  final short = isShort ?? item.isShort;
  return showModalBottomSheet<void>(
    context: context,
    showDragHandle: true,
    isScrollControlled: true,
    builder: (ctx) {
      Widget tile(IconData icon, String label, Future<void> Function() run) => ListTile(
            leading: Icon(icon),
            title: Text(label),
            onTap: () {
              Navigator.pop(ctx);
              run();
            },
          );
      return SafeArea(
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                title: Text(item.title, maxLines: 2, overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontWeight: FontWeight.w600)),
                subtitle: item.channelTitle == null ? null : Text(item.channelTitle!),
              ),
              const Divider(height: 1),
              if (!fromPlayer)
                tile(Icons.play_arrow, 'Play', () async => ref.read(playerProvider.notifier).play(item)),
              tile(Icons.star_outline, 'Rate', () => rateVideo(context, ref, item)),
              tile(Icons.queue, 'Add to queue', () => addToQueue(context, ref, item)),
              tile(Icons.category_outlined, 'Recategorize', () => recategorize(context, ref, item)),
              tile(
                Icons.smart_display_outlined,
                short ? 'Unmark as Short' : 'Mark as Short',
                () => toggleShort(context, ref, item, !short),
              ),
              tile(Icons.block, 'Block video', () => blockVideo(context, ref, item)),
              tile(Icons.person_off_outlined, 'Block channel', () => blockChannel(context, ref, item)),
              tile(Icons.unsubscribe_outlined, 'Unsubscribe from channel',
                  () => unsubscribeChannel(context, ref, item)),
              tile(Icons.delete_outline, 'Delete', () => deleteVideo(context, ref, item)),
              tile(Icons.open_in_new, 'Open in YouTube', () => openInYouTube(context, item)),
            ],
          ),
        ),
      );
    },
  );
}
