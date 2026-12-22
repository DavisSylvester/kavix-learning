import 'package:flutter_test/flutter_test.dart';
import 'package:youtube_daily_digest/core/auth/auth_provider.dart';
import 'package:youtube_daily_digest/features/runs/logic/run_poller.dart';
import 'package:youtube_daily_digest/features/runs/models/run.dart';
import 'package:youtube_daily_digest/router.dart';

Run run(String status) => Run(id: 'r', source: 'topic', startedAt: 'x', status: status);

void main() {
  group('pollRun', () {
    test('polls until the run leaves "running"', () async {
      final statuses = ['running', 'running', 'success'];
      var calls = 0;
      final seen = <String>[];
      var delays = 0;
      final result = await pollRun(
        (id) async => run(statuses[calls++]),
        'r',
        onProgress: (r) => seen.add(r.status),
        delay: (_) async => delays++,
      );
      expect(result.isSuccess, isTrue);
      expect(calls, 3);
      expect(delays, 2);
      expect(seen, ['running', 'running', 'success']);
    });

    test('gives up after maxPolls', () async {
      var calls = 0;
      final result = await pollRun(
        (id) async {
          calls++;
          return run('running');
        },
        'r',
        maxPolls: 4,
        delay: (_) async {},
      );
      expect(result.isRunning, isTrue);
      expect(calls, 4);
    });

    test('stops on failed runs', () async {
      final result = await pollRun((id) async => run('failed'), 'r', delay: (_) async {});
      expect(result.isFailed, isTrue);
    });
  });

  group('authRedirect', () {
    test('unknown -> splash', () {
      expect(authRedirect(AuthStatus.unknown, '/topics'), '/splash');
      expect(authRedirect(AuthStatus.unknown, '/splash'), isNull);
    });
    test('signed out -> sign-in', () {
      expect(authRedirect(AuthStatus.signedOut, '/videos'), '/sign-in');
      expect(authRedirect(AuthStatus.signedOut, '/sign-in'), isNull);
    });
    test('signed in leaves auth screens', () {
      expect(authRedirect(AuthStatus.signedIn, '/sign-in'), '/topics');
      expect(authRedirect(AuthStatus.signedIn, '/splash'), '/topics');
      expect(authRedirect(AuthStatus.signedIn, '/queue'), isNull);
    });
  });
}
