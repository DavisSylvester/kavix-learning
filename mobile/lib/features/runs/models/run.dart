import 'package:youtube_daily_digest/core/api/json_helpers.dart';
import 'package:youtube_daily_digest/features/videos/models/video.dart';

class Run {
  final String id;
  final String source;
  final String? topicId;
  final String? topicName;
  final String startedAt;
  final String? finishedAt;
  final String status;
  final int discoveredCount;
  final int shortlistedCount;
  final int emailedCount;
  final String? publishedAfter;
  final String? ranker;
  final String? rankerNote;
  final String? error;

  const Run({
    required this.id,
    required this.source,
    this.topicId,
    this.topicName,
    required this.startedAt,
    this.finishedAt,
    required this.status,
    this.discoveredCount = 0,
    this.shortlistedCount = 0,
    this.emailedCount = 0,
    this.publishedAfter,
    this.ranker,
    this.rankerNote,
    this.error,
  });

  factory Run.fromJson(Map<String, dynamic> json) => Run(
        id: asString(json['id']),
        source: asString(json['source'], fallback: 'topic'),
        topicId: asStringOrNull(json['topicId']),
        topicName: asStringOrNull(json['topicName']),
        startedAt: asString(json['startedAt']),
        finishedAt: asStringOrNull(json['finishedAt']),
        status: asString(json['status'], fallback: 'running'),
        discoveredCount: asInt(json['discoveredCount']),
        shortlistedCount: asInt(json['shortlistedCount']),
        emailedCount: asInt(json['emailedCount']),
        publishedAfter: asStringOrNull(json['publishedAfter']),
        ranker: asStringOrNull(json['ranker']),
        rankerNote: asStringOrNull(json['rankerNote']),
        error: asStringOrNull(json['error']),
      );

  bool get isRunning => status == 'running';
  bool get isSuccess => status == 'success';
  bool get isFailed => status == 'failed';
}

class RunVideoDetail {
  final Video video;
  final String runId;
  final String? topicId;
  final String queryText;
  final double ruleScore;
  final double llmScore;
  final double finalScore;
  final String? reason;
  final String? summary;
  final List<String> tags;
  final bool includedInEmail;
  final int? rankPosition;

  const RunVideoDetail({
    required this.video,
    required this.runId,
    this.topicId,
    this.queryText = '',
    this.ruleScore = 0,
    this.llmScore = 0,
    this.finalScore = 0,
    this.reason,
    this.summary,
    this.tags = const [],
    this.includedInEmail = false,
    this.rankPosition,
  });

  factory RunVideoDetail.fromJson(Map<String, dynamic> json) => RunVideoDetail(
        video: Video.fromJson(json),
        runId: asString(json['runId']),
        topicId: asStringOrNull(json['topicId']),
        queryText: asString(json['queryText']),
        ruleScore: asDouble(json['ruleScore']),
        llmScore: asDouble(json['llmScore']),
        finalScore: asDouble(json['finalScore']),
        reason: asStringOrNull(json['reason']),
        summary: asStringOrNull(json['summary']),
        tags: (json['tags'] is List)
            ? (json['tags'] as List).map((t) => t.toString()).toList()
            : const [],
        includedInEmail: asBool(json['includedInEmail']),
        rankPosition: asIntOrNull(json['rankPosition']),
      );
}

class Stats {
  final int totalVideos;
  final int totalTopics;
  final int totalRatings;
  final int runsToday;
  final int videosDiscoveredToday;
  final double avgRating;

  const Stats({
    this.totalVideos = 0,
    this.totalTopics = 0,
    this.totalRatings = 0,
    this.runsToday = 0,
    this.videosDiscoveredToday = 0,
    this.avgRating = 0,
  });

  factory Stats.fromJson(Map<String, dynamic> json) => Stats(
        totalVideos: asInt(json['totalVideos']),
        totalTopics: asInt(json['totalTopics']),
        totalRatings: asInt(json['totalRatings']),
        runsToday: asInt(json['runsToday']),
        videosDiscoveredToday: asInt(json['videosDiscoveredToday']),
        avgRating: asDouble(json['avgRating']),
      );
}
