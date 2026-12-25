import 'package:flutter_test/flutter_test.dart';
import 'package:kavix_learning/core/push/push_config.dart';
import 'package:kavix_learning/core/push/push_service.dart';
import 'package:kavix_learning/features/feedback/logic/early_exit.dart';
import 'package:kavix_learning/features/feedback/models/feedback_result.dart';
import 'package:kavix_learning/features/feedback/models/reason_info.dart';
import 'package:kavix_learning/features/tuning/models/tuning_panel.dart';
import 'package:kavix_learning/features/videos/models/video.dart';

void main() {
  group('early exit', () {
    test('prompts when leaving before 30% watched', () {
      expect(shouldPromptEarlyExit(watchedSeconds: 60, durationSeconds: 600, alreadyJudged: false), isTrue);
    });
    test('does not prompt past 30%, on a mis-tap, when judged or with unknown length', () {
      expect(shouldPromptEarlyExit(watchedSeconds: 200, durationSeconds: 600, alreadyJudged: false), isFalse);
      expect(shouldPromptEarlyExit(watchedSeconds: 1, durationSeconds: 600, alreadyJudged: false), isFalse);
      expect(shouldPromptEarlyExit(watchedSeconds: 60, durationSeconds: 600, alreadyJudged: true), isFalse);
      expect(shouldPromptEarlyExit(watchedSeconds: 60, durationSeconds: 0, alreadyJudged: false), isFalse);
    });
  });

  group('feedback models', () {
    test('parses a feedback reply', () {
      final r = FeedbackResult.fromJson({
        'feedback': {'videoId': 'v1', 'verdict': 'down', 'reasons': ['not_channel'], 'topicId': 't1'},
        'hidden': true,
        'tunePrompt': true,
      });
      expect(r.videoId, 'v1');
      expect(r.reasons, ['not_channel']);
      expect(r.hidden, isTrue);
      expect(r.tunePrompt, isTrue);
      expect(r.topicId, 't1');
    });

    test('parses reason chips and the built-in fallback covers both directions', () {
      final c = ReasonInfo.fromJson({'id': 'clickbait', 'label': 'Clickbait', 'verdict': 'down', 'scope': 'global'});
      expect(c.label, 'Clickbait');
      expect(kDefaultReasons.where((r) => r.verdict == 'up'), isNotEmpty);
      expect(kDefaultReasons.map((r) => r.id), contains('already_seen'));
    });

    test('videos carry the caller verdict and copyWith can clear it', () {
      final v = Video.fromJson({'videoId': 'a', 'title': 'T', 'verdict': 'up', 'reasons': ['great_depth']});
      expect(v.verdict, 'up');
      expect(v.reasons, ['great_depth']);
      final cleared = v.copyWith(clearVerdict: true);
      expect(cleared.verdict, isNull);
      expect(cleared.reasons, isEmpty);
    });
  });

  group('tuning panel', () {
    test('parses profile, Better picks and the refine budget', () {
      final p = TuningPanel.fromJson({
        'topicId': 't1',
        'profile': {'wants': ['Builds'], 'avoids': ['Intros']},
        'betterPicks': [
          {'videoId': 'v9', 'title': 'Router build', 'query': 'q', 'summary': 's', 'becauseOf': {'videoId': 'v1', 'title': 'Intro video'}},
        ],
        'refine': {'refinesToday': 3, 'cap': 30, 'allowed': true},
      });
      expect(p.profile?.wants, ['Builds']);
      expect(p.betterPicks.single.video.videoId, 'v9');
      expect(p.betterPicks.single.becauseOfTitle, 'Intro video');
      expect(p.refinesToday, 3);
      expect(p.refineCap, 30);
    });

    test('a panel without a profile or picks parses empty', () {
      final p = TuningPanel.fromJson({'topicId': 't1', 'profile': null, 'betterPicks': [], 'refine': {}});
      expect(p.profile, isNull);
      expect(p.betterPicks, isEmpty);
    });
  });

  group('query suggestions', () {
    test('parse with the decide flag and describe themselves', () {
      final p = TuningPanel.fromJson({
        'topicId': 't',
        'suggestions': [
          {'id': 's1', 'action': 'add_exclusion', 'before': 'extrusion', 'after': 'review', 'rationale': 'Two review dislikes.'},
          {'id': 's2', 'action': 'add', 'before': null, 'after': 'cnc build', 'rationale': 'r'},
        ],
        'canDecide': true,
        'tunePrompt': true,
      });
      expect(p.canDecide, isTrue);
      expect(p.tunePrompt, isTrue);
      expect(p.suggestions.first.description, 'Exclude “review” from “extrusion”');
      expect(p.suggestions.last.description, 'Add the query “cnc build”');
    });
  });

  group('push', () {
    test('is off without Firebase settings', () {
      expect(PushConfig.enabled, isFalse);
    });
    test('a tapped notification opens its topic', () {
      expect(topicIdFromPushData({'kind': 'suggestions', 'topicId': 't1'}), 't1');
      expect(topicIdFromPushData({'kind': 'other'}), isNull);
      expect(topicIdFromPushData({'topicId': ''}), isNull);
    });
    test('a notification opens the topic with every other filter cleared', () {
      final f = filterForTopic('t9');
      expect(f.topicId, 't9');
      expect(f.activeCount, 1);
    });
  });
}
