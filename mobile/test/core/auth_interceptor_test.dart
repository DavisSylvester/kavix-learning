import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:youtube_daily_digest/core/api/auth_interceptor.dart';

/// Replies 200 only when the bearer token equals [validToken]; otherwise 401.
/// Never touches the network.
class FakeAdapter implements HttpClientAdapter {
  final String validToken;
  final List<String?> seenAuth = [];

  FakeAdapter(this.validToken);

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final auth = options.headers['Authorization'] as String?;
    seenAuth.add(auth);
    final ok = auth == 'Bearer $validToken';
    return ResponseBody.fromString(
      jsonEncode(ok ? {'ok': true} : {'error': 'Unauthorized'}),
      ok ? 200 : 401,
      headers: {
        Headers.contentTypeHeader: ['application/json'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  group('AuthInterceptor', () {
    late String currentToken;
    late int refreshCalls;
    late int failures;
    late String? refreshResult;

    Dio build(FakeAdapter adapter) {
      final dio = Dio(BaseOptions(baseUrl: 'http://test.local'));
      dio.httpClientAdapter = adapter;
      dio.interceptors.add(AuthInterceptor(
        dio: dio,
        getToken: () async => currentToken,
        refreshToken: () async {
          refreshCalls++;
          if (refreshResult != null) currentToken = refreshResult!;
          return refreshResult;
        },
        onAuthFailure: () => failures++,
      ));
      return dio;
    }

    setUp(() {
      currentToken = 'stale';
      refreshCalls = 0;
      failures = 0;
      refreshResult = 'fresh';
    });

    test('adds the bearer token to requests', () async {
      currentToken = 'good';
      final adapter = FakeAdapter('good');
      final res = await build(adapter).get<dynamic>('/v1/topics');
      expect(res.statusCode, 200);
      expect(adapter.seenAuth, ['Bearer good']);
      expect(refreshCalls, 0);
    });

    test('on 401 refreshes once and replays with the new token', () async {
      final adapter = FakeAdapter('fresh');
      final res = await build(adapter).get<dynamic>('/v1/topics');
      expect(res.statusCode, 200);
      expect(refreshCalls, 1);
      expect(failures, 0);
      expect(adapter.seenAuth, ['Bearer stale', 'Bearer fresh']);
    });

    test('signs the user out when refresh is impossible', () async {
      refreshResult = null;
      final adapter = FakeAdapter('fresh');
      await expectLater(
        build(adapter).get<dynamic>('/v1/topics'),
        throwsA(isA<DioException>()),
      );
      expect(refreshCalls, 1);
      expect(failures, 1);
    });

    test('does not loop when the refreshed token is also rejected', () async {
      refreshResult = 'still-bad';
      final adapter = FakeAdapter('fresh');
      await expectLater(
        build(adapter).get<dynamic>('/v1/topics'),
        throwsA(isA<DioException>()),
      );
      expect(refreshCalls, 1, reason: 'refresh must be attempted only once');
      expect(adapter.seenAuth.length, 2);
      expect(failures, 1);
    });
  });
}
