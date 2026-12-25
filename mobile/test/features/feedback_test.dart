import 'package:flutter_test/flutter_test.dart';
import 'package:kavix_learning/features/feedback/logic/early_exit.dart';
import 'package:kavix_learning/features/feedback/models/feedback_result.dart';
import 'package:kavix_learning/features/feedback/models/reason_info.dart';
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
}
