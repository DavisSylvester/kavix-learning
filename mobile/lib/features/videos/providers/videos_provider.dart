import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:youtube_daily_digest/core/api/api_service.dart';
import 'package:youtube_daily_digest/features/videos/models/video.dart';
import 'package:youtube_daily_digest/features/videos/models/video_filter.dart';

final videoFilterProvider =
    StateProvider<VideoFilter>((ref) => const VideoFilter());

class VideoListState {
  final List<Video> videos;
  final int total;
  final int page;
  final bool hasMore;
  final bool loadingMore;
  final String? loadMoreError;

  const VideoListState({
    this.videos = const [],
    this.total = 0,
    this.page = 1,
    this.hasMore = false,
    this.loadingMore = false,
    this.loadMoreError,
  });

  VideoListState copyWith({
    List<Video>? videos,
    int? total,
    int? page,
    bool? hasMore,
    bool? loadingMore,
    String? loadMoreError,
    bool clearError = false,
  }) =>
      VideoListState(
        videos: videos ?? this.videos,
        total: total ?? this.total,
        page: page ?? this.page,
        hasMore: hasMore ?? this.hasMore,
        loadingMore: loadingMore ?? this.loadingMore,
        loadMoreError: clearError ? null : (loadMoreError ?? this.loadMoreError),
      );
}

/// Paged video list; rebuilds from page 1 whenever the filter changes.
class VideosNotifier extends AsyncNotifier<VideoListState> {
  @override
  Future<VideoListState> build() async {
    final filter = ref.watch(videoFilterProvider);
    final res = await ref.read(apiServiceProvider).getVideos(filter);
    return VideoListState(
      videos: res.videos,
      total: res.total,
      page: res.page,
      hasMore: res.hasNextPage,
    );
  }

  Future<void> refresh() async {
    ref.invalidateSelf();
    await future;
  }

  Future<void> loadMore() async {
    final current = state.valueOrNull;
    if (current == null || !current.hasMore || current.loadingMore) return;
    state = AsyncData(current.copyWith(loadingMore: true, clearError: true));
    try {
      final filter = ref.read(videoFilterProvider);
      final res = await ref
          .read(apiServiceProvider)
          .getVideos(filter, page: current.page + 1);
      final known = current.videos.map((v) => v.videoId).toSet();
      state = AsyncData(current.copyWith(
        videos: [
          ...current.videos,
          ...res.videos.where((v) => !known.contains(v.videoId)),
        ],
        total: res.total,
        page: res.page,
        hasMore: res.hasNextPage,
        loadingMore: false,
      ));
    } on Object catch (e) {
      state = AsyncData(current.copyWith(
        loadingMore: false,
        loadMoreError: e.toString(),
      ));
    }
  }

  void _mutate(List<Video> Function(List<Video>) fn) {
    final c = state.valueOrNull;
    if (c == null) return;
    state = AsyncData(c.copyWith(videos: fn(c.videos)));
  }

  void removeLocal(String videoId) =>
      _mutate((l) => l.where((v) => v.videoId != videoId).toList());

  void removeChannelLocal(String channelId) =>
      _mutate((l) => l.where((v) => v.channelId != channelId).toList());

  void patchLocal(String videoId, Video Function(Video) fn) =>
      _mutate((l) => l.map((v) => v.videoId == videoId ? fn(v) : v).toList());
}

final videosProvider =
    AsyncNotifierProvider<VideosNotifier, VideoListState>(VideosNotifier.new);

final categoriesProvider = FutureProvider.autoDispose<List<String>>(
  (ref) => ref.watch(apiServiceProvider).getCategories(),
);
