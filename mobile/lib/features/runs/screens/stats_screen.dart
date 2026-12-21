import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:youtube_daily_digest/features/runs/providers/runs_provider.dart';
import 'package:youtube_daily_digest/shared/theme.dart';
import 'package:youtube_daily_digest/shared/widgets/common.dart';

class StatsScreen extends ConsumerWidget {
  const StatsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final stats = ref.watch(statsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Stats')),
      body: stats.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ErrorView(error: e, onRetry: () => ref.invalidate(statsProvider)),
        data: (s) {
          final tiles = <(String, String, IconData)>[
            ('Total videos', '${s.totalVideos}', Icons.video_library),
            ('Topics', '${s.totalTopics}', Icons.search),
            ('Ratings', '${s.totalRatings}', Icons.star),
            ('Average rating', s.avgRating.toStringAsFixed(2), Icons.trending_up),
            ('Runs today', '${s.runsToday}', Icons.history),
            ('Discovered today', '${s.videosDiscoveredToday}', Icons.fiber_new),
          ];
          return RefreshIndicator(
            onRefresh: () async => ref.refresh(statsProvider.future),
            child: GridView.count(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 140),
              crossAxisCount: 2,
              childAspectRatio: 1.6,
              mainAxisSpacing: 8,
              crossAxisSpacing: 8,
              children: [
                for (final (label, value, icon) in tiles)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(icon, color: kPrimaryRed),
                          const SizedBox(height: 4),
                          Text(value, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold)),
                          Text(label, style: const TextStyle(color: kMutedGray, fontSize: 12)),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          );
        },
      ),
    );
  }
}
