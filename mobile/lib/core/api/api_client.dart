import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:youtube_daily_digest/core/api/auth_interceptor.dart';
import 'package:youtube_daily_digest/core/auth/auth_service.dart';
import 'package:youtube_daily_digest/core/config/app_config.dart';

BaseOptions _baseOptions(String baseUrl) => BaseOptions(
      baseUrl: baseUrl,
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 30),
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
    );

/// Authenticated client for `/v1`.
Dio createDioClient({
  required AuthService auth,
  required AuthFailureHandler onAuthFailure,
  String? baseUrl,
}) {
  final dio = Dio(_baseOptions(baseUrl ?? AppConfig.v1Url));
  dio.interceptors.add(
    AuthInterceptor(
      dio: dio,
      getToken: auth.accessToken,
      refreshToken: auth.forceRefresh,
      onAuthFailure: onAuthFailure,
    ),
  );
  if (kDebugMode) {
    dio.interceptors.add(
      LogInterceptor(
        requestHeader: false,
        responseBody: false,
        logPrint: (obj) => debugPrint(obj.toString()),
      ),
    );
  }
  return dio;
}

/// Unauthenticated client for root routes such as `/ready`.
Dio createPublicDio() => Dio(_baseOptions(AppConfig.rootUrl));

/// A short, user-facing message for a failed call.
String describeError(Object error) {
  if (error is DioException) {
    final data = error.response?.data;
    if (data is Map && data['message'] is String) {
      return data['message'] as String;
    }
    if (data is Map && data['error'] is String) return data['error'] as String;
    return switch (error.type) {
      DioExceptionType.connectionTimeout ||
      DioExceptionType.receiveTimeout ||
      DioExceptionType.sendTimeout =>
        'The server took too long to respond.',
      DioExceptionType.connectionError => 'Cannot reach the server.',
      _ => 'Request failed (${error.response?.statusCode ?? 'no response'}).',
    };
  }
  return error.toString();
}

/// HTTP status of a failed call, if any.
int? statusOf(Object error) =>
    error is DioException ? error.response?.statusCode : null;
