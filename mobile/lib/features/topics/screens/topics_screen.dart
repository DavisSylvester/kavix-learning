import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:youtube_daily_digest/features/topics/providers/topics_provider.dart';
import 'package:youtube_daily_digest/features/topics/widgets/topic_card.dart';
import 'package:youtube_daily_digest/features/topics/widgets/topic_dialogs.dart';
import 'package:youtube_daily_digest/shared/widgets/common.dart';

class TopicsScreen extends ConsumerWidget {
  const TopicsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final topics = ref.watch(topicsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Topics'), actions: const [ServerStatusChip()]),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () async {
          final r = await showTopicDialog(context);
          if (r == null || !context.mounted) return;
          await runGuarded(
            context,
            () => ref.read(topicsProvider.notifier).addTopic(r.name, maxAgeDays: r.maxAgeDays),
            success: 'Topic created',
          );
        },
        icon: const Icon(Icons.add),
        label: const Text('Topic'),
      ),
      body: topics.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ErrorView(error: e, onRetry: () => ref.invalidate(topicsProvider)),
        data: (list) => RefreshIndicator(
          onRefresh: () => ref.read(topicsProvider.notifier).refresh(),
          child: list.isEmpty
              ? ListView(children: const [
                  SizedBox(height: 120),
                  EmptyView(icon: Icons.search, message: 'No topics yet. Tap + to create one.'),
                ])
              : ListView.builder(
                  padding: const EdgeInsets.only(top: 6, bottom: 140),
                  itemCount: list.length,
                  itemBuilder: (_, i) => TopicCard(key: ValueKey(list[i].id), topic: list[i]),
                ),
        ),
      ),
    );
  }
}
