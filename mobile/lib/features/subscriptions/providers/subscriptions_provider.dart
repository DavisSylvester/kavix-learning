import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:kavix_learning/core/api/api_service.dart';
import 'package:kavix_learning/features/subscriptions/models/subscription_status.dart';

final subscriptionStatusProvider =
    FutureProvider.autoDispose<SubscriptionStatus>(
  (ref) => ref.watch(apiServiceProvider).getSubscriptionStatus(),
);
