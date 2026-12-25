import 'package:kavix_learning/core/api/json_helpers.dart';

/// One reason chip, as `GET /v1/feedback/reasons` describes it.
class ReasonInfo {
  final String id;
  final String label;

  /// `up` or `down`.
  final String verdict;
  final String group;

  /// `topic`, `global` or `hard`.
  final String scope;

  const ReasonInfo({
    required this.id,
    required this.label,
    required this.verdict,
    this.group = '',
    this.scope = 'global',
  });

  factory ReasonInfo.fromJson(Map<String, dynamic> json) => ReasonInfo(
        id: asString(json['id']),
        label: asString(json['label']),
        verdict: asString(json['verdict'], fallback: 'down'),
        group: asString(json['group']),
        scope: asString(json['scope'], fallback: 'global'),
      );
}

/// Used when the API can't be reached for the list, so the sheet still works.
const List<ReasonInfo> kDefaultReasons = [
  ReasonInfo(id: 'off_topic', label: 'Off-topic', verdict: 'down', group: 'content', scope: 'topic'),
  ReasonInfo(id: 'too_basic', label: 'Too basic', verdict: 'down', group: 'content', scope: 'topic'),
  ReasonInfo(id: 'too_advanced', label: 'Too advanced', verdict: 'down', group: 'content', scope: 'topic'),
  ReasonInfo(id: 'clickbait', label: 'Clickbait', verdict: 'down', group: 'style'),
  ReasonInfo(id: 'too_long', label: 'Too long', verdict: 'down', group: 'style'),
  ReasonInfo(id: 'low_quality', label: 'Low quality', verdict: 'down', group: 'style'),
  ReasonInfo(id: 'shorts', label: 'Shorts', verdict: 'down', group: 'format'),
  ReasonInfo(id: 'livestream', label: 'Livestream', verdict: 'down', group: 'format'),
  ReasonInfo(id: 'reaction_review', label: 'Reaction/review', verdict: 'down', group: 'format'),
  ReasonInfo(id: 'not_channel', label: 'Not this channel', verdict: 'down', group: 'hard', scope: 'hard'),
  ReasonInfo(id: 'already_seen', label: 'Already seen', verdict: 'down', group: 'hard', scope: 'hard'),
  ReasonInfo(id: 'great_depth', label: 'Great depth', verdict: 'up', group: 'like', scope: 'topic'),
  ReasonInfo(id: 'right_level', label: 'Right level', verdict: 'up', group: 'like', scope: 'topic'),
  ReasonInfo(id: 'good_channel', label: 'Good channel', verdict: 'up', group: 'like'),
  ReasonInfo(id: 'more_like_this', label: 'More like this', verdict: 'up', group: 'like', scope: 'topic'),
];
