import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:youtube_daily_digest/features/topics/models/topic.dart';
import 'package:youtube_daily_digest/features/topics/providers/topics_provider.dart';
import 'package:youtube_daily_digest/features/topics/widgets/topic_dialogs.dart';
import 'package:youtube_daily_digest/shared/theme.dart';
import 'package:youtube_daily_digest/shared/widgets/common.dart';

class TopicCard extends ConsumerWidget {
  final Topic topic;

  const TopicCard({super.key, required this.topic});

  String _lastRunText() {
    final run = topic.lastRun;
    if (run == null) return 'Never run';
    final d = DateTime.tryParse(run.startedAt)?.toLocal();
    final when = d == null ? '' : DateFormat('MMM d, h:mm a').format(d);
    return '${run.status} $when - ${run.discoveredCount} found';
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final notifier = ref.read(topicsProvider.notifier);
    final progress = ref.watch(searchProgressProvider)[topic.id];
    final searching = progress != null;
    final ranker = topic.lastRun?.ranker;

    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      child: ExpansionTile(
        shape: const Border(),
        collapsedShape: const Border(),
        title: Row(
          children: [
            Expanded(
              child: Text(
                topic.name,
                style: TextStyle(
                  fontWeight: FontWeight.w600,
                  color: topic.isActive ? null : kMutedGray,
                ),
              ),
            ),
            if (ranker != null)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(
                  color: (ranker == 'claude' ? Colors.deepPurple : kSuccessGreen)
                      .withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(
                  ranker,
                  style: TextStyle(
                    fontSize: 11,
                    color: ranker == 'claude' ? Colors.deepPurple : kSuccessGreen,
                  ),
                ),
              ),
          ],
        ),
        subtitle: Text(
          '${topic.videoCount} videos - ${topic.maxAgeLabel}\n${_lastRunText()}',
          style: const TextStyle(fontSize: 12),
        ),
        children: [
          if (searching)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const LinearProgressIndicator(),
                  const SizedBox(height: 4),
                  Text(
                    'Searching... ${progress.discoveredCount} discovered, ${progress.shortlistedCount} shortlisted',
                    style: const TextStyle(fontSize: 12, color: kMutedGray),
                  ),
                ],
              ),
            ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Wrap(
              spacing: 8,
              children: [
                FilledButton.icon(
                  onPressed: searching
                      ? null
                      : () async {
                          try {
                            final run = await notifier.searchNow(topic.id);
                            if (context.mounted) {
                              showMessage(
                                context,
                                run.isFailed
                                    ? 'Search failed: ${run.error ?? 'unknown error'}'
                                    : 'Search finished: ${run.discoveredCount} found',
                              );
                            }
                          } on Object catch (e) {
                            if (context.mounted) showMessage(context, e.toString());
                          }
                        },
                  icon: const Icon(Icons.search),
                  label: const Text('Search now'),
                ),
                OutlinedButton.icon(
                  onPressed: () async {
                    final r = await showTopicDialog(context, topic: topic);
                    if (r == null || !context.mounted) return;
                    await runGuarded(
                      context,
                      () => notifier.updateTopic(
                        topic.id,
                        name: r.name,
                        isActive: r.isActive,
                        maxAgeDays: r.maxAgeDays,
                        clearMaxAge: r.maxAgeDays == null,
                      ),
                    );
                  },
                  icon: const Icon(Icons.edit_outlined),
                  label: const Text('Edit'),
                ),
                OutlinedButton.icon(
                  onPressed: () async {
                    final ok = await confirmDialog(
                      context,
                      title: 'Delete topic?',
                      message: 'Delete "${topic.name}" and its queries?',
                      confirmLabel: 'Delete',
                    );
                    if (!ok || !context.mounted) return;
                    await runGuarded(context, () => notifier.deleteTopic(topic.id));
                  },
                  icon: const Icon(Icons.delete_outline, color: kDangerRed),
                  label: const Text('Delete'),
                ),
              ],
            ),
          ),
          const Divider(),
          for (final q in topic.queries)
            ListTile(
              dense: true,
              title: Text(q.queryText, style: TextStyle(color: q.isActive ? null : kMutedGray)),
              subtitle: Text('Priority ${q.priority}'),
              leading: Switch(
                value: q.isActive,
                onChanged: (v) => runGuarded(
                  context,
                  () => notifier.toggleQuery(topicId: topic.id, queryId: q.id, isActive: v),
                ),
              ),
              trailing: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  IconButton(
                    icon: const Icon(Icons.edit_outlined, size: 20),
                    onPressed: () async {
                      final r = await showQueryDialog(context, query: q);
                      if (r == null || !context.mounted) return;
                      await runGuarded(
                        context,
                        () => notifier.updateQuery(
                          topicId: topic.id,
                          queryId: q.id,
                          queryText: r.text,
                          priority: r.priority,
                        ),
                      );
                    },
                  ),
                  IconButton(
                    icon: const Icon(Icons.delete_outline, size: 20, color: kDangerRed),
                    onPressed: () => runGuarded(
                      context,
                      () => notifier.deleteQuery(topicId: topic.id, queryId: q.id),
                    ),
                  ),
                ],
              ),
            ),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: () async {
                final r = await showQueryDialog(context);
                if (r == null || !context.mounted) return;
                await runGuarded(
                  context,
                  () => notifier.addQuery(
                    topicId: topic.id,
                    queryText: r.text,
                    priority: r.priority,
                  ),
                );
              },
              icon: const Icon(Icons.add),
              label: const Text('Add query'),
            ),
          ),
        ],
      ),
    );
  }
}
