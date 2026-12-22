import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:youtube_daily_digest/core/api/api_client.dart';
import 'package:youtube_daily_digest/core/api/api_service.dart';
import 'package:youtube_daily_digest/features/runs/screens/runs_screen.dart';
import 'package:youtube_daily_digest/features/subscriptions/providers/subscriptions_provider.dart';
import 'package:youtube_daily_digest/shared/theme.dart';
import 'package:youtube_daily_digest/shared/widgets/common.dart';

class SubscriptionsScreen extends ConsumerWidget {
  const SubscriptionsScreen({super.key});

  Future<void> _connect(BuildContext context, WidgetRef ref) async {
    try {
      final url = await ref.read(apiServiceProvider).connectSubscriptions();
      if (url.isEmpty) {
        if (context.mounted) showMessage(context, 'The server returned no authorization URL.');
        return;
      }
      await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
      if (context.mounted) {
        showMessage(context, 'Finish signing in with Google, then pull down to refresh.');
      }
    } on Object catch (e) {
      if (context.mounted) showMessage(context, describeError(e));
    }
  }

  Future<void> _runNow(BuildContext context, WidgetRef ref) async {
    try {
      final runId = await ref.read(apiServiceProvider).runSubscriptions();
      ref.invalidate(subscriptionStatusProvider);
      if (context.mounted && runId.isNotEmpty) {
        showMessage(context, 'Subscription run started.');
        context.push('/more/runs/$runId');
      }
    } on Object catch (e) {
      if (!context.mounted) return;
      showMessage(
        context,
        statusOf(e) == 409 ? 'YouTube is not connected yet. Tap Connect YouTube first.' : describeError(e),
      );
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final status = ref.watch(subscriptionStatusProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Subscriptions')),
      body: status.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ErrorView(error: e, onRetry: () => ref.invalidate(subscriptionStatusProvider)),
        data: (s) => RefreshIndicator(
          onRefresh: () async => ref.refresh(subscriptionStatusProvider.future),
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Card(
                child: ListTile(
                  leading: Icon(
                    s.connected ? Icons.check_circle : Icons.link_off,
                    color: s.connected ? kSuccessGreen : kMutedGray,
                  ),
                  title: Text(s.connected ? 'YouTube connected' : 'YouTube not connected'),
                  subtitle: Text(
                    s.connected
                        ? '${s.channelCount ?? '?'} subscribed channels'
                        : 'Connect your YouTube account to digest your subscriptions.',
                  ),
                ),
              ),
              if (s.lastRun != null)
                Card(
                  child: ListTile(
                    leading: Icon(Icons.circle, size: 14, color: runStatusColor(s.lastRun!)),
                    title: Text('Last run: ${s.lastRun!.status}'),
                    subtitle: Text('${formatDateTime(s.lastRun!.startedAt)} - ${s.lastRun!.discoveredCount} found'),
                    onTap: () => context.push('/more/runs/${s.lastRun!.id}'),
                  ),
                ),
              const SizedBox(height: 12),
              FilledButton.icon(
                onPressed: () => _connect(context, ref),
                icon: const Icon(Icons.link),
                label: Text(s.connected ? 'Reconnect YouTube' : 'Connect YouTube'),
              ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: s.connected ? () => _runNow(context, ref) : null,
                icon: const Icon(Icons.play_arrow),
                label: const Text('Run now'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
