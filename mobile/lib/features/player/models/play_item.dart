import 'package:youtube_daily_digest/features/queue/models/queue_item.dart';
import 'package:youtube_daily_digest/features/videos/models/video.dart';

/// Minimal description of something the player can play.
class PlayItem {
  final String videoId;
  final String title;
  final String? channelTitle;
  final String? channelId;
  final String? thumbnailUrl;
  final bool isShort;

  const PlayItem({
    required this.videoId,
    required this.title,
    this.channelTitle,
    this.channelId,
    this.thumbnailUrl,
    this.isShort = false,
  });

  factory PlayItem.fromVideo(Video v) => PlayItem(
        videoId: v.videoId,
        title: v.title,
        channelTitle: v.channelTitle,
        channelId: v.channelId,
        thumbnailUrl: v.thumbnailUrl,
        isShort: v.isShort,
      );

  factory PlayItem.fromQueue(QueueItem q) => PlayItem(
        videoId: q.videoId,
        title: q.title,
        channelTitle: q.channelTitle,
        thumbnailUrl: q.thumbnailUrl,
      );

  String get thumbnail =>
      thumbnailUrl ?? 'https://i.ytimg.com/vi/$videoId/hqdefault.jpg';

  String get youtubeUrl => isShort
      ? 'https://www.youtube.com/shorts/$videoId'
      : 'https://www.youtube.com/watch?v=$videoId';
}
