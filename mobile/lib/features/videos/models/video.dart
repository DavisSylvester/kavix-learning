import 'package:kavix_learning/core/api/json_helpers.dart';

class Video {
  final String videoId;
  final String title;
  final String description;
  final String? channelId;
  final String? channelTitle;
  final String publishedAt;
  final String url;
  final String? thumbnailUrl;
  final String firstSeenAt;
  final bool isShort;
  final String defaultLanguage;
  final String source;
  final String? parentCategory;
  final String? subCategory;
  final int? rating;

  /// The caller's thumbs verdict (`up`/`down`) and chips.
  final String? verdict;
  final List<String> reasons;

  const Video({
    required this.videoId,
    required this.title,
    this.description = '',
    this.channelId,
    this.channelTitle,
    this.publishedAt = '',
    this.url = '',
    this.thumbnailUrl,
    this.firstSeenAt = '',
    this.isShort = false,
    this.defaultLanguage = 'en',
    this.source = 'topic',
    this.parentCategory,
    this.subCategory,
    this.rating,
    this.verdict,
    this.reasons = const [],
  });

  factory Video.fromJson(Map<String, dynamic> json) => Video(
        videoId: asString(json['videoId']),
        title: asString(json['title']),
        description: asString(json['description']),
        channelId: asStringOrNull(json['channelId']),
        channelTitle: asStringOrNull(json['channelTitle']),
        publishedAt: asString(json['publishedAt']),
        url: asString(json['url']),
        thumbnailUrl: asStringOrNull(json['thumbnailUrl']),
        firstSeenAt: asString(json['firstSeenAt']),
        isShort: asBool(json['isShort']),
        defaultLanguage: asString(json['defaultLanguage'], fallback: 'en'),
        source: asString(json['source'], fallback: 'topic'),
        parentCategory: asStringOrNull(json['parentCategory']),
        subCategory: asStringOrNull(json['subCategory']),
        rating: asIntOrNull(json['rating']),
        verdict: asStringOrNull(json['verdict']),
        reasons: (json['reasons'] is List ? json['reasons'] as List : const []).map((e) => e.toString()).toList(),
      );

  Video copyWith({
    int? rating,
    String? verdict,
    bool clearVerdict = false,
    List<String>? reasons,
    bool? isShort,
    String? parentCategory,
    String? subCategory,
  }) =>
      Video(
        videoId: videoId,
        title: title,
        description: description,
        channelId: channelId,
        channelTitle: channelTitle,
        publishedAt: publishedAt,
        url: url,
        thumbnailUrl: thumbnailUrl,
        firstSeenAt: firstSeenAt,
        isShort: isShort ?? this.isShort,
        defaultLanguage: defaultLanguage,
        source: source,
        parentCategory: parentCategory ?? this.parentCategory,
        subCategory: subCategory ?? this.subCategory,
        rating: rating ?? this.rating,
        verdict: clearVerdict ? null : (verdict ?? this.verdict),
        reasons: clearVerdict ? const [] : (reasons ?? this.reasons),
      );

  String get youtubeUrl => isShort
      ? 'https://www.youtube.com/shorts/$videoId'
      : 'https://www.youtube.com/watch?v=$videoId';

  String get thumbnail =>
      thumbnailUrl ?? 'https://i.ytimg.com/vi/$videoId/hqdefault.jpg';

  String? get categoryLabel {
    final parent = parentCategory;
    if (parent == null || parent.isEmpty) return null;
    final sub = subCategory;
    return (sub == null || sub.isEmpty) ? parent : '$parent / $sub';
  }
}

class VideosResponse {
  final List<Video> videos;
  final int total;
  final int page;
  final int pageSize;

  const VideosResponse({
    required this.videos,
    required this.total,
    required this.page,
    required this.pageSize,
  });

  factory VideosResponse.fromJson(Map<String, dynamic> json) => VideosResponse(
        videos: asMapList(json['videos']).map(Video.fromJson).toList(),
        total: asInt(json['total']),
        page: asInt(json['page'], fallback: 1),
        pageSize: asInt(json['pageSize'], fallback: 50),
      );

  bool get hasNextPage => page * pageSize < total;
}
