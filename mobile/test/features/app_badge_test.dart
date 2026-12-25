import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kavix_learning/shared/widgets/app_badge.dart';

void main() {
  testWidgets('AppBadge shows its label and icon', (tester) async {
    await tester.pumpWidget(const MaterialApp(
      home: Scaffold(body: Center(child: AppBadge('Short', color: Colors.red, icon: Icons.bolt))),
    ));
    expect(find.text('Short'), findsOneWidget);
    expect(find.byIcon(Icons.bolt), findsOneWidget);
  });

  test('badgeColorFor is stable and from the palette', () {
    final a = badgeColorFor('Software / AI Coding Tools');
    expect(badgeColorFor('Software / AI Coding Tools'), a);
    expect(kBadgePalette, contains(a));
  });
}
