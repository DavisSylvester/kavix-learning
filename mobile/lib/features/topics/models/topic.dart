import 'package:youtube_daily_digest/core/api/json_helpers.dart';
import 'package:youtube_daily_digest/features/runs/models/run.dart';

class TopicQuery {
  final String id;
  final String queryText;
  final int priority;
  final bool isActive;

  const TopicQuery({
    required this.id,
    required this.queryText,
    required this.priority,
    required this.isActive,
  });

  factory TopicQuery.fromJson(Map<String, dynamic> json) => TopicQuery(
        id: asString(json['id']),
        queryText: asString(json['queryText']),
        priority: asInt(json['priority'], fallback: 1),
        isActive: asBool(json['isActive'], fallback: true),
      );

  TopicQuery copyWith({String? queryText, int? priority, bool? isActive}) =>
      TopicQuery(
        id: id,
        queryText: queryText ?? this.queryText,
        priority: priority ?? this.priority,
        isActive: isActive ?? this.isActive,
      );
}

class Topic {
  final String id;
  final String name;
  final String slug;
  final bool isActive;
  final int? maxAgeDays;
  final String createdAt;
  final int videoCount;
  final Run? lastRun;
  final List<TopicQuery> queries;

  const Topic({
    required this.id,
    required this.name,
    this.slug = '',
    required this.isActive,
    this.maxAgeDays,
    this.createdAt = '',
    this.videoCount = 0,
    this.lastRun,
    this.queries = const [],
  });

  factory Topic.fromJson(Map<String, dynamic> json) {
    final lastRun = json['lastRun'];
    return Topic(
      id: asString(json['id']),
      name: asString(json['name']),
      slug: asString(json['slug']),
      isActive: asBool(json['isActive'], fallback: true),
      maxAgeDays: asIntOrNull(json['maxAgeDays']),
      createdAt: asString(json['createdAt']),
      videoCount: asInt(json['videoCount']),
      lastRun: lastRun is Map<String, dynamic> ? Run.fromJson(lastRun) : null,
      queries: asMapList(json['queries']).map(TopicQuery.fromJson).toList(),
    );
  }

  Topic copyWith({
    String? name,
    bool? isActive,
    int? maxAgeDays,
    bool clearMaxAgeDays = false,
    int? videoCount,
    Run? lastRun,
    List<TopicQuery>? queries,
  }) =>
      Topic(
        id: id,
        name: name ?? this.name,
        slug: slug,
        isActive: isActive ?? this.isActive,
        maxAgeDays: clearMaxAgeDays ? null : (maxAgeDays ?? this.maxAgeDays),
        createdAt: createdAt,
        videoCount: videoCount ?? this.videoCount,
        lastRun: lastRun ?? this.lastRun,
        queries: queries ?? this.queries,
      );

  /// Human label for the "published within" window.
  String get maxAgeLabel {
    final d = maxAgeDays;
    if (d == null) return 'Any age';
    return switch (d) {
      7 => 'Last week',
      30 => 'Last month',
      90 => 'Last 3 months',
      365 => 'Last year',
      _ => 'Last $d days',
    };
  }
}
