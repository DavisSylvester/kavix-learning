import 'package:kavix_learning/core/api/json_helpers.dart';
import 'package:kavix_learning/features/videos/models/video.dart';

/// A video found by a refined search after a dislike.
class BetterPick {
  final Video video;
  final String? summary;
  final String query;
  final String? becauseOfTitle;

  const BetterPick({required this.video, this.summary, this.query = '', this.becauseOfTitle});

  factory BetterPick.fromJson(Map<String, dynamic> json) {
    final because = json['becauseOf'] is Map ? (json['becauseOf'] as Map).cast<String, dynamic>() : null;
    return BetterPick(
      video: Video.fromJson(json),
      summary: asStringOrNull(json['summary']),
      query: asString(json['query']),
      becauseOfTitle: because == null ? null : asStringOrNull(because['title']),
    );
  }
}

/// What the AI learned about the caller's taste for one topic.
class TopicProfile {
  final List<String> wants;
  final List<String> avoids;

  const TopicProfile({this.wants = const [], this.avoids = const []});

  factory TopicProfile.fromJson(Map<String, dynamic> json) => TopicProfile(
        wants: _strings(json['wants']),
        avoids: _strings(json['avoids']),
      );
}

List<String> _strings(Object? v) => v is List ? v.map((e) => e.toString()).toList() : const [];

/// A proposed change to a topic's saved queries.
class QuerySuggestion {
  final String id;
  final String action;
  final String? before;
  final String? after;
  final String rationale;

  const QuerySuggestion({required this.id, required this.action, this.before, this.after, this.rationale = ''});

  factory QuerySuggestion.fromJson(Map<String, dynamic> json) => QuerySuggestion(
        id: asString(json['id']),
        action: asString(json['action']),
        before: asStringOrNull(json['before']),
        after: asStringOrNull(json['after']),
        rationale: asString(json['rationale']),
      );

  /// One plain sentence for the change.
  String get description => switch (action) {
        'add' => 'Add the query “${after ?? ''}”',
        'replace' => 'Change “${before ?? ''}” to “${after ?? ''}”',
        'deactivate' => 'Turn off the query “${before ?? ''}”',
        'add_exclusion' => 'Exclude “${after ?? ''}” from “${before ?? ''}”',
        _ => action,
      };
}

/// `GET /v1/topics/:id/tuning`.
class TuningPanel {
  final String topicId;
  final TopicProfile? profile;
  final List<BetterPick> betterPicks;
  final int refinesToday;
  final int refineCap;
  final List<QuerySuggestion> suggestions;
  final bool canDecide;
  final bool tunePrompt;

  const TuningPanel({
    required this.topicId,
    this.profile,
    this.betterPicks = const [],
    this.refinesToday = 0,
    this.refineCap = 0,
    this.suggestions = const [],
    this.canDecide = false,
    this.tunePrompt = false,
  });

  factory TuningPanel.fromJson(Map<String, dynamic> json) {
    final refine = json['refine'] is Map ? (json['refine'] as Map).cast<String, dynamic>() : <String, dynamic>{};
    return TuningPanel(
      topicId: asString(json['topicId']),
      profile: json['profile'] is Map ? TopicProfile.fromJson((json['profile'] as Map).cast<String, dynamic>()) : null,
      betterPicks: asMapList(json['betterPicks']).map(BetterPick.fromJson).toList(),
      refinesToday: asInt(refine['refinesToday']),
      refineCap: asInt(refine['cap']),
      suggestions: asMapList(json['suggestions']).map(QuerySuggestion.fromJson).toList(),
      canDecide: asBool(json['canDecide']),
      tunePrompt: asBool(json['tunePrompt']),
    );
  }
}
