import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:youtube_daily_digest/features/digest/providers/digest_provider.dart';
import 'package:youtube_daily_digest/features/player/models/play_item.dart';
import 'package:youtube_daily_digest/features/player/providers/player_provider.dart';
import 'package:youtube_daily_digest/features/runs/screens/runs_screen.dart';
import 'package:youtube_daily_digest/features/videos/widgets/video_actions.dart';
import 'package:youtube_daily_digest/shared/theme.dart';
import 'package:youtube_daily_digest/shared/widgets/common.dart';

class DigestScreen extends ConsumerWidget {
  const DigestScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final digest = ref.watch(digestProvider);
    final source = ref.watch(digestSourceProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Digest'), actions: const [ServerStatusChip()]),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(8),
            child: Wrap(spacing: 6, children: [
              for (final (String? v, String label) in const [
                (null, 'All'),
                ('topic', 'Topics'),
                ('subscription', 'Subscriptions'),
              ])
                ChoiceChip(
                  label: Text(label),
                  selected: source == v,
                  onSelected: (_) => ref.read(digestSourceProvider.notifier).state = v,
                ),
            ]),
          ),
          Expanded(
            child: digest.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => ErrorView(error: e, onRetry: () => ref.invalidate(digestProvider)),
              data: (d) => RefreshIndicator(
                onRefresh: () async => ref.refresh(digestProvider.future),
                child: d.sections.isEmpty
                    ? ListView(children: const [
                        SizedBox(height: 100),
                        EmptyView(icon: Icons.article_outlined, message: 'No digest yet. Run a topic search first.'),
                      ])
                    : ListView(
                        padding: const EdgeInsets.only(bottom: 140),
                        children: [
                          if (d.generatedAt != null)
                            Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 16),
                              child: Text('Generated ${formatDateTime(d.generatedAt!)}',
                                  style: const TextStyle(color: kMutedGray, fontSize: 12)),
                            ),
                          for (final s in d.sections) ...[
                            Padding(
                              padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
                              child: Text(s.category,
                                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                                        fontWeight: FontWeight.bold,
                                        color: kPrimaryRed,
                                      )),
                            ),
                            for (final v in s.videos)
                              ListTile(
                                isThreeLine: v.summary != null,
                                title: Text(v.video.title, maxLines: 2, overflow: TextOverflow.ellipsis),
                                subtitle: Text(
                                  [
                                    if (v.video.channelTitle != null) v.video.channelTitle!,
                                    if (v.summary != null) v.summary!,
                                  ].join('\n'),
                                  maxLines: 3,
                                  overflow: TextOverflow.ellipsis,
                                ),
                                onTap: () => ref.read(playerProvider.notifier).play(PlayItem.fromVideo(v.video)),
                                onLongPress: () => showVideoActions(context, ref, PlayItem.fromVideo(v.video)),
                              ),
                          ],
                        ],
                      ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
