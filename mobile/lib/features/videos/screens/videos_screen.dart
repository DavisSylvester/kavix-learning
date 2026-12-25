import 'package:flutter/material.dart';
import 'package:kavix_learning/features/feedback/widgets/feedback_sheet.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:kavix_learning/features/player/models/play_item.dart';
import 'package:kavix_learning/features/player/providers/player_provider.dart';
import 'package:kavix_learning/features/queue/providers/queue_provider.dart';
import 'package:kavix_learning/features/tuning/widgets/better_picks_section.dart';
import 'package:kavix_learning/features/videos/providers/videos_provider.dart';
import 'package:kavix_learning/features/videos/widgets/filter_sheet.dart';
import 'package:kavix_learning/features/videos/widgets/video_actions.dart';
import 'package:kavix_learning/features/videos/widgets/video_tile.dart';
import 'package:kavix_learning/shared/widgets/common.dart';

class VideosScreen extends ConsumerStatefulWidget {
  const VideosScreen({super.key});

  @override
  ConsumerState<VideosScreen> createState() => _VideosScreenState();
}

class _VideosScreenState extends ConsumerState<VideosScreen> {
  final ScrollController _scroll = ScrollController();

  @override
  void initState() {
    super.initState();
    _scroll.addListener(() {
      if (_scroll.position.pixels > _scroll.position.maxScrollExtent - 400) {
        ref.read(videosProvider.notifier).loadMore();
      }
    });
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final videos = ref.watch(videosProvider);
    final filter = ref.watch(videoFilterProvider);
    final queued = ref.watch(queuedIdsProvider);
    final playingId = ref.watch(playerProvider.select((s) => s.current?.videoId));

    return Scaffold(
      appBar: AppBar(
        title: const Text('Videos'),
        actions: [
          const ServerStatusChip(),
          Badge(
            isLabelVisible: filter.activeCount > 0,
            label: Text('${filter.activeCount}'),
            alignment: Alignment.topRight,
            offset: const Offset(-6, 6),
            child: IconButton(
              icon: const Icon(Icons.filter_list),
              tooltip: 'Filters',
              onPressed: () => showFilterSheet(context),
            ),
          ),
        ],
      ),
      body: videos.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ErrorView(error: e, onRetry: () => ref.invalidate(videosProvider)),
        data: (state) {
          if (state.videos.isEmpty) {
            return RefreshIndicator(
              onRefresh: () => ref.read(videosProvider.notifier).refresh(),
              child: ListView(children: [
                if (filter.topicId != null) BetterPicksSection(topicId: filter.topicId!),
                const SizedBox(height: 120),
                const EmptyView(icon: Icons.video_library_outlined, message: 'No videos match these filters.'),
              ]),
            );
          }
          return RefreshIndicator(
            onRefresh: () => ref.read(videosProvider.notifier).refresh(),
            child: ListView.builder(
              controller: _scroll,
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.only(top: 4, bottom: 16),
              itemCount: state.videos.length + 1 + (filter.topicId != null ? 1 : 0),
              itemBuilder: (context, index) {
                final header = filter.topicId != null;
                if (header && index == 0) return BetterPicksSection(topicId: filter.topicId!);
                final i = header ? index - 1 : index;
                if (i == state.videos.length) {
                  if (state.loadingMore) {
                    return const Padding(
                      padding: EdgeInsets.all(16),
                      child: Center(child: CircularProgressIndicator()),
                    );
                  }
                  if (state.loadMoreError != null) {
                    return TextButton(
                      onPressed: () => ref.read(videosProvider.notifier).loadMore(),
                      child: const Text('Failed to load more - tap to retry'),
                    );
                  }
                  return Padding(
                    padding: const EdgeInsets.all(16),
                    child: Center(
                      child: Text('${state.videos.length} of ${state.total}',
                          style: const TextStyle(color: Colors.grey)),
                    ),
                  );
                }
                final v = state.videos[i];
                final item = PlayItem.fromVideo(v);
                return VideoTile(
                  video: v,
                  inQueue: queued.contains(v.videoId),
                  playing: playingId == v.videoId,
                  onTap: () => ref.read(playerProvider.notifier).play(item),
                  onMenu: () => showVideoActions(context, ref, item, isShort: v.isShort),
                  onThumb: (dir) => v.verdict == dir
                      ? clearFeedback(context, ref, item)
                      : giveFeedback(context, ref, item,
                          verdict: dir, topicId: ref.read(videoFilterProvider).topicId),
                  onNoMatch: () => markNoMatch(context, ref, item,
                      topicId: ref.read(videoFilterProvider).topicId),
                );
              },
            ),
          );
        },
      ),
    );
  }
}
