import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:youtube_daily_digest/core/api/api_service.dart';
import 'package:youtube_daily_digest/features/digest/models/digest.dart';

/// null = all sources, otherwise 'topic' | 'subscription'.
final digestSourceProvider = StateProvider<String?>((ref) => null);

final digestProvider = FutureProvider.autoDispose<Digest>((ref) {
  final source = ref.watch(digestSourceProvider);
  return ref.watch(apiServiceProvider).getLatestDigest(source: source);
});
