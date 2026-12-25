import 'package:flutter_test/flutter_test.dart';
import 'package:kavix_learning/features/player/widgets/player_overlay.dart';

void main() {
  group('formatPlayTime', () {
    test('shows position and length once the length is known', () {
      expect(formatPlayTime(65, 750), '1:05 / 12:30');
    });

    test('shows only the position while the length is unknown', () {
      expect(formatPlayTime(7, 0), '0:07');
    });

    test('pads seconds', () {
      expect(formatPlayTime(0, 137), '0:00 / 2:17');
    });
  });
}
