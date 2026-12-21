import 'package:youtube_daily_digest/core/api/json_helpers.dart';
import 'package:youtube_daily_digest/features/runs/models/run.dart';

class SubscriptionStatus {
  final bool connected;
  final int? channelCount;
  final Run? lastRun;

  const SubscriptionStatus({
    required this.connected,
    this.channelCount,
    this.lastRun,
  });

  factory SubscriptionStatus.fromJson(Map<String, dynamic> json) {
    final lastRun = json['lastRun'];
    return SubscriptionStatus(
      connected: asBool(json['connected']),
      channelCount: asIntOrNull(json['channelCount']),
      lastRun: lastRun is Map<String, dynamic> ? Run.fromJson(lastRun) : null,
    );
  }
}
