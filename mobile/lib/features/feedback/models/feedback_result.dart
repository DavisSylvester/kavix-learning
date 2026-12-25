import 'package:kavix_learning/core/api/json_helpers.dart';

/// Reply of `POST /v1/feedback`.
class FeedbackResult {
  final String videoId;
  final String verdict;
  final List<String> reasons;
  final String? topicId;

  /// A hard rule now hides the video (and for "Not this channel", its channel).
  final bool hidden;

  /// The server suggests reviewing this topic's tuning (after N dislikes).
  final bool tunePrompt;

  const FeedbackResult({
    required this.videoId,
    required this.verdict,
    this.reasons = const [],
    this.topicId,
    this.hidden = false,
    this.tunePrompt = false,
  });

  factory FeedbackResult.fromJson(Map<String, dynamic> json) {
    final f = json['feedback'] is Map ? (json['feedback'] as Map).cast<String, dynamic>() : <String, dynamic>{};
    return FeedbackResult(
      videoId: asString(f['videoId']),
      verdict: asString(f['verdict'], fallback: 'down'),
      reasons: (f['reasons'] is List ? f['reasons'] as List : const []).map((e) => e.toString()).toList(),
      topicId: asStringOrNull(f['topicId']),
      hidden: asBool(json['hidden']),
      tunePrompt: asBool(json['tunePrompt']),
    );
  }
}

/// What the user picked in the sheet.
class FeedbackChoice {
  final String verdict;
  final List<String> reasons;
  final String? note;
  final String channelScope;

  const FeedbackChoice({
    required this.verdict,
    this.reasons = const [],
    this.note,
    this.channelScope = 'global',
  });
}
