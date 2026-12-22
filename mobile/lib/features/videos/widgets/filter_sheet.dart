import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:youtube_daily_digest/features/topics/providers/topics_provider.dart';
import 'package:youtube_daily_digest/features/videos/models/video_filter.dart';
import 'package:youtube_daily_digest/features/videos/providers/videos_provider.dart';

const List<int> kWithinPresets = [7, 30, 90, 365];

Future<void> showFilterSheet(BuildContext context) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (_) => const _FilterSheet(),
  );
}

class _FilterSheet extends ConsumerWidget {
  const _FilterSheet();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final filter = ref.watch(videoFilterProvider);
    final notifier = ref.read(videoFilterProvider.notifier);
    final topics = ref.watch(topicsProvider).valueOrNull ?? const [];
    final categories = ref.watch(categoriesProvider).valueOrNull ?? const <String>[];

    Widget section(String title, Widget child) => Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
              const SizedBox(height: 6),
              child,
            ],
          ),
        );

    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Expanded(
                  child: Text('Filters', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                ),
                TextButton(
                  onPressed: () => notifier.state = const VideoFilter(),
                  child: const Text('Reset'),
                ),
              ],
            ),
            section(
              'Topic',
              Wrap(spacing: 6, children: [
                ChoiceChip(
                  label: const Text('All'),
                  selected: filter.topicId == null,
                  onSelected: (_) => notifier.state = filter.copyWith(clearTopic: true),
                ),
                for (final t in topics)
                  ChoiceChip(
                    label: Text(t.name),
                    selected: filter.topicId == t.id,
                    onSelected: (_) => notifier.state = filter.copyWith(topicId: t.id),
                  ),
              ]),
            ),
            section(
              'Source',
              Wrap(spacing: 6, children: [
                for (final (String? v, String label) in const [
                  (null, 'All'),
                  ('topic', 'Topics'),
                  ('subscription', 'Subscriptions'),
                ])
                  ChoiceChip(
                    label: Text(label),
                    selected: filter.source == v,
                    onSelected: (_) => notifier.state =
                        v == null ? filter.copyWith(clearSource: true) : filter.copyWith(source: v),
                  ),
              ]),
            ),
            if (categories.isNotEmpty)
              section(
                'Category',
                Wrap(spacing: 6, children: [
                  ChoiceChip(
                    label: const Text('All'),
                    selected: filter.category == null,
                    onSelected: (_) => notifier.state = filter.copyWith(clearCategory: true),
                  ),
                  for (final c in categories)
                    ChoiceChip(
                      label: Text(c),
                      selected: filter.category == c,
                      onSelected: (_) => notifier.state = filter.copyWith(category: c),
                    ),
                ]),
              ),
            section(
              'Shorts',
              Wrap(spacing: 6, children: [
                for (final (bool? v, String label) in const [
                  (null, 'Include'),
                  (false, 'Hide Shorts'),
                  (true, 'Only Shorts'),
                ])
                  ChoiceChip(
                    label: Text(label),
                    selected: filter.isShort == v,
                    onSelected: (_) => notifier.state =
                        v == null ? filter.copyWith(clearShort: true) : filter.copyWith(isShort: v),
                  ),
              ]),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('English only'),
              value: filter.englishOnly,
              onChanged: (v) => notifier.state = filter.copyWith(englishOnly: v),
            ),
            section(
              'Published within',
              Wrap(spacing: 6, children: [
                ChoiceChip(
                  label: const Text('Any'),
                  selected: filter.publishedWithinDays == null,
                  onSelected: (_) => notifier.state = filter.copyWith(clearPublishedWithin: true),
                ),
                for (final d in kWithinPresets)
                  ChoiceChip(
                    label: Text('$d days'),
                    selected: filter.publishedWithinDays == d,
                    onSelected: (_) => notifier.state = filter.copyWith(publishedWithinDays: d),
                  ),
                ActionChip(
                  label: Text(
                    filter.publishedWithinDays != null &&
                            !kWithinPresets.contains(filter.publishedWithinDays)
                        ? '${filter.publishedWithinDays} days'
                        : 'Custom',
                  ),
                  onPressed: () async {
                    final v = await _askDays(context);
                    if (v != null) notifier.state = filter.copyWith(publishedWithinDays: v);
                  },
                ),
              ]),
            ),
            section(
              'First seen on',
              Row(children: [
                OutlinedButton.icon(
                  icon: const Icon(Icons.calendar_today, size: 16),
                  label: Text(filter.date ?? 'Any date'),
                  onPressed: () async {
                    final picked = await showDatePicker(
                      context: context,
                      initialDate: DateTime.tryParse(filter.date ?? '') ?? DateTime.now(),
                      firstDate: DateTime(2024),
                      lastDate: DateTime.now(),
                    );
                    if (picked != null) {
                      notifier.state = filter.copyWith(date: DateFormat('yyyy-MM-dd').format(picked));
                    }
                  },
                ),
                if (filter.date != null)
                  IconButton(
                    icon: const Icon(Icons.clear),
                    onPressed: () => notifier.state = filter.copyWith(clearDate: true),
                  ),
              ]),
            ),
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Done'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Asks for a number of days 1-3650. Shared with topic creation.
Future<int?> _askDays(BuildContext context) async {
  final controller = TextEditingController();
  final result = await showDialog<int>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: const Text('Published within (days)'),
      content: TextField(
        controller: controller,
        keyboardType: TextInputType.number,
        autofocus: true,
        decoration: const InputDecoration(hintText: '1 - 3650'),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        FilledButton(
          onPressed: () {
            final v = int.tryParse(controller.text.trim());
            if (v != null && v >= 1 && v <= 3650) Navigator.pop(ctx, v);
          },
          child: const Text('OK'),
        ),
      ],
    ),
  );
  return result;
}

Future<int?> askCustomDays(BuildContext context) => _askDays(context);
