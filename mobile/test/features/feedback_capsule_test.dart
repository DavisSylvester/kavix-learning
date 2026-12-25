import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kavix_learning/features/feedback/widgets/thumbs.dart';

void main() {
  Future<List<String>> pressed(WidgetTester tester, {String? verdict}) async {
    final calls = <String>[];
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: Center(
          child: FeedbackCapsule(
            verdict: verdict,
            onPressed: calls.add,
            onNoMatch: () => calls.add('no_match'),
          ),
        ),
      ),
    ));
    return calls;
  }

  testWidgets('labels the three actions for screen readers', (tester) async {
    await pressed(tester);
    expect(find.bySemanticsLabel('More like this'), findsOneWidget);
    expect(find.bySemanticsLabel('Not for me'), findsOneWidget);
    expect(find.bySemanticsLabel("Doesn't match criteria"), findsOneWidget);
    expect(find.text('Not a match'), findsOneWidget);
  });

  testWidgets('says the active verdict can be undone', (tester) async {
    await pressed(tester, verdict: 'up');
    expect(find.bySemanticsLabel('More like this (tap to undo)'), findsOneWidget);
  });

  testWidgets('reports taps', (tester) async {
    final calls = await pressed(tester);
    await tester.tap(find.byKey(const ValueKey('thumb-down')));
    await tester.tap(find.byKey(const ValueKey('no-match')));
    expect(calls, ['down', 'no_match']);
  });
}
