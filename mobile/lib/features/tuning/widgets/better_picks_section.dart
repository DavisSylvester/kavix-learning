import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:kavix_learning/core/api/api_client.dart';
import 'package:kavix_learning/core/api/api_service.dart';
import 'package:kavix_learning/features/feedback/widgets/feedback_sheet.dart';
import 'package:kavix_learning/features/feedback/widgets/thumbs.dart';
import 'package:kavix_learning/features/player/models/play_item.dart';
import 'package:kavix_learning/features/player/providers/player_provider.dart';
import 'package:kavix_learning/features/tuning/models/tuning_panel.dart';
import 'package:kavix_learning/features/tuning/providers/tuning_provider.dart';
import 'package:kavix_learning/shared/theme.dart';
import 'package:kavix_learning/shared/widgets/common.dart';

/// "Better picks" at the top of a topic's video list: videos a refined search found after a dislike.
class BetterPicksSection extends ConsumerWidget {
  final String topicId;

  const BetterPicksSection({super.key, required this.topicId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final panel = ref.watch(tuningPanelProvider(topicId));
    final waiting = ref.watch(picksRefreshProvider).contains(topicId);
    return Card(
      key: const ValueKey('better-picks'),
      margin: const EdgeInsets.fromLTRB(12, 4, 12, 8),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(Icons.auto_awesome, size: 18, color: kPrimaryRed),
                const SizedBox(width: 6),
                const Expanded(child: Text('Better picks', style: TextStyle(fontWeight: FontWeight.w600))),
                IconButton(
                  tooltip: 'Tune now',
                  icon: const Icon(Icons.tune),
                  onPressed: () async {
                    await runGuarded(context, () => ref.read(apiServiceProvider).tuneNow(topicId), success: 'Tuned');
                    ref.invalidate(tuningPanelProvider(topicId));
                  },
                ),
              ],
            ),
            if (waiting)
              const Padding(
                padding: EdgeInsets.only(bottom: 4),
                child: Text('Looking for better picks… about two minutes.', style: TextStyle(fontSize: 12, color: kMutedGray)),
              ),
            panel.when(
              loading: () => const Padding(padding: EdgeInsets.all(8), child: LinearProgressIndicator()),
              error: (e, _) => Text(describeError(e), style: const TextStyle(color: kDangerRed, fontSize: 12)),
              data: (p) => p.betterPicks.isEmpty
                  ? const Padding(
                      padding: EdgeInsets.only(right: 8, bottom: 4),
                      child: Text("Pass on a video with a thumbs-down and the AI searches again for ones you'd like more.",
                          style: TextStyle(fontSize: 12, color: kMutedGray)),
                    )
                  : Column(children: [for (final pick in p.betterPicks) _PickRow(topicId: topicId, pick: pick)]),
            ),
          ],
        ),
      ),
    );
  }
}

class _PickRow extends ConsumerWidget {
  final String topicId;
  final BetterPick pick;

  const _PickRow({required this.topicId, required this.pick});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final item = PlayItem.fromVideo(pick.video);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          GestureDetector(
            onTap: () => ref.read(playerProvider.notifier).play(item),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(6),
              child: CachedNetworkImage(imageUrl: item.thumbnail, width: 96, height: 54, fit: BoxFit.cover,
                  errorWidget: (_, _, _) => const SizedBox(width: 96, height: 54, child: ColoredBox(color: Colors.black12))),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(pick.video.title, maxLines: 2, overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
                if (pick.becauseOfTitle != null)
                  Text('Because you passed on “${pick.becauseOfTitle}”', maxLines: 1, overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 11, fontStyle: FontStyle.italic, color: kMutedGray)),
              ],
            ),
          ),
          Column(
            children: [
              Thumbs(
                verdict: null,
                size: 16,
                onPressed: (dir) async {
                  final r = await giveFeedback(context, ref, item, verdict: dir, topicId: topicId);
                  if (r != null) ref.invalidate(tuningPanelProvider(topicId));
                },
              ),
              IconButton(
                tooltip: 'Dismiss',
                visualDensity: VisualDensity.compact,
                iconSize: 16,
                icon: const Icon(Icons.close),
                onPressed: () async {
                  await runGuarded(context, () => ref.read(apiServiceProvider).dismissPick(topicId, pick.video.videoId));
                  ref.invalidate(tuningPanelProvider(topicId));
                },
              ),
            ],
          ),
        ],
      ),
    );
  }
}
