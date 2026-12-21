import 'package:flutter/material.dart';
import 'package:youtube_daily_digest/features/topics/models/topic.dart';
import 'package:youtube_daily_digest/features/topics/widgets/max_age_picker.dart';

class TopicFormResult {
  final String name;
  final bool isActive;
  final int? maxAgeDays;

  const TopicFormResult({
    required this.name,
    required this.isActive,
    required this.maxAgeDays,
  });
}

/// Create (topic == null) or edit a topic.
Future<TopicFormResult?> showTopicDialog(BuildContext context, {Topic? topic}) {
  return showDialog<TopicFormResult>(
    context: context,
    builder: (_) => _TopicDialog(topic: topic),
  );
}

class _TopicDialog extends StatefulWidget {
  final Topic? topic;

  const _TopicDialog({this.topic});

  @override
  State<_TopicDialog> createState() => _TopicDialogState();
}

class _TopicDialogState extends State<_TopicDialog> {
  late final TextEditingController _name =
      TextEditingController(text: widget.topic?.name ?? '');
  late bool _active = widget.topic?.isActive ?? true;
  late int? _maxAge = widget.topic?.maxAgeDays;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final editing = widget.topic != null;
    return AlertDialog(
      title: Text(editing ? 'Edit topic' : 'New topic'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
              controller: _name,
              autofocus: !editing,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(labelText: 'Name'),
            ),
            const SizedBox(height: 12),
            MaxAgePicker(value: _maxAge, onChanged: (v) => setState(() => _maxAge = v)),
            if (editing)
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Active'),
                value: _active,
                onChanged: (v) => setState(() => _active = v),
              ),
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
        FilledButton(
          onPressed: () {
            final name = _name.text.trim();
            if (name.isEmpty) return;
            Navigator.pop(
              context,
              TopicFormResult(name: name, isActive: _active, maxAgeDays: _maxAge),
            );
          },
          child: Text(editing ? 'Save' : 'Create'),
        ),
      ],
    );
  }
}

class QueryFormResult {
  final String text;
  final int priority;

  const QueryFormResult(this.text, this.priority);
}

Future<QueryFormResult?> showQueryDialog(BuildContext context, {TopicQuery? query}) {
  final text = TextEditingController(text: query?.queryText ?? '');
  var priority = query?.priority ?? 1;
  return showDialog<QueryFormResult>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setState) => AlertDialog(
        title: Text(query == null ? 'Add query' : 'Edit query'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
              controller: text,
              autofocus: true,
              decoration: const InputDecoration(labelText: 'Search query'),
            ),
            const SizedBox(height: 12),
            Text('Priority: $priority'),
            Slider(
              min: 1,
              max: 10,
              divisions: 9,
              value: priority.toDouble(),
              label: '$priority',
              onChanged: (v) => setState(() => priority = v.round()),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () {
              final t = text.text.trim();
              if (t.isEmpty) return;
              Navigator.pop(ctx, QueryFormResult(t, priority));
            },
            child: const Text('Save'),
          ),
        ],
      ),
    ),
  );
}
