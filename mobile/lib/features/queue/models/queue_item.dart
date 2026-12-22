import 'package:youtube_daily_digest/core/api/json_helpers.dart';

class QueueItem {
  final String id;
  final String videoId;
  final String title;
  final String? channelTitle;
  final String? thumbnailUrl;
  final int position;
  final String addedAt;

  const QueueItem({
    required this.id,
    required this.videoId,
    required this.title,
    this.channelTitle,
    this.thumbnailUrl,
    this.position = 0,
    this.addedAt = '',
  });

  factory QueueItem.fromJson(Map<String, dynamic> json) => QueueItem(
        id: asString(json['id']),
        videoId: asString(json['videoId']),
        title: asString(json['title']),
        channelTitle: asStringOrNull(json['channelTitle']),
        thumbnailUrl: asStringOrNull(json['thumbnailUrl']),
        position: asInt(json['position']),
        addedAt: asString(json['addedAt']),
      );

  String get thumbnail =>
      thumbnailUrl ?? 'https://i.ytimg.com/vi/$videoId/hqdefault.jpg';
}

class PlaylistResult {
  final String playlistId;
  final String url;
  final int added;

  const PlaylistResult({
    required this.playlistId,
    required this.url,
    required this.added,
  });

  factory PlaylistResult.fromJson(Map<String, dynamic> json) => PlaylistResult(
        playlistId: asString(json['playlistId']),
        url: asString(json['url']),
        added: asInt(json['added']),
      );
}
