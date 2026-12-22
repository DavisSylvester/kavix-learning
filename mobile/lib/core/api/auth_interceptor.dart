import 'dart:async';

import 'package:dio/dio.dart';

typedef TokenGetter = Future<String?> Function();
typedef AuthFailureHandler = void Function();

/// Adds `Authorization: Bearer <token>` to every request. On a 401 it asks for
/// a forced credentials refresh once, replays the request with the new token
/// and, if that still fails, reports the session as expired.
class AuthInterceptor extends Interceptor {
  static const String retriedKey = 'authRetried';

  final Dio _dio;
  final TokenGetter _getToken;
  final TokenGetter _refreshToken;
  final AuthFailureHandler _onAuthFailure;

  Future<String?>? _refreshing;

  AuthInterceptor({
    required Dio dio,
    required TokenGetter getToken,
    required TokenGetter refreshToken,
    required AuthFailureHandler onAuthFailure,
  })  : _dio = dio,
        _getToken = getToken,
        _refreshToken = refreshToken,
        _onAuthFailure = onAuthFailure;

  @override
  Future<void> onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    final token = await _getToken();
    if (token != null && token.isNotEmpty) {
      options.headers['Authorization'] = 'Bearer $token';
    }
    handler.next(options);
  }

  @override
  Future<void> onError(
    DioException err,
    ErrorInterceptorHandler handler,
  ) async {
    final request = err.requestOptions;
    if (err.response?.statusCode != 401) {
      handler.next(err);
      return;
    }
    if (request.extra[retriedKey] == true) {
      _onAuthFailure();
      handler.next(err);
      return;
    }

    final String? fresh = await (_refreshing ??= _refreshToken().whenComplete(
      () => _refreshing = null,
    ));
    if (fresh == null || fresh.isEmpty) {
      _onAuthFailure();
      handler.next(err);
      return;
    }

    request.headers['Authorization'] = 'Bearer $fresh';
    request.extra[retriedKey] = true;
    try {
      final Response<dynamic> response = await _dio.fetch<dynamic>(request);
      handler.resolve(response);
    } on DioException catch (e) {
      handler.next(e);
    }
  }
}
