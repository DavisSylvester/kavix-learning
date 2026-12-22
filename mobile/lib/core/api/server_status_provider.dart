import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:youtube_daily_digest/core/api/api_service.dart';

enum ServerStatus { checking, ready, down }

/// Polls the public `GET /ready` every 30 seconds.
final serverStatusProvider = StreamProvider.autoDispose<ServerStatus>((ref) async* {
  final dio = ref.watch(publicDioProvider);
  while (true) {
    try {
      final res = await dio.get<dynamic>('/ready');
      yield (res.statusCode ?? 500) < 300 ? ServerStatus.ready : ServerStatus.down;
    } on Object {
      yield ServerStatus.down;
    }
    await Future<void>.delayed(const Duration(seconds: 30));
  }
});
