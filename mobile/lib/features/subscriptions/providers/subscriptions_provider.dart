import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:youtube_daily_digest/core/api/api_service.dart';
import 'package:youtube_daily_digest/features/subscriptions/models/subscription_status.dart';

final subscriptionStatusProvider =
    FutureProvider.autoDispose<SubscriptionStatus>(
  (ref) => ref.watch(apiServiceProvider).getSubscriptionStatus(),
);
