import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:kavix_learning/core/api/api_service.dart';
import 'package:kavix_learning/features/feedback/models/feedback_result.dart';
import 'package:kavix_learning/features/feedback/models/reason_info.dart';
import 'package:kavix_learning/features/feedback/providers/reasons_provider.dart';
import 'package:kavix_learning/features/player/models/play_item.dart';
import 'package:kavix_learning/features/tuning/providers/tuning_provider.dart';
import 'package:kavix_learning/features/tuning/widgets/better_picks_section.dart';
import 'package:kavix_learning/features/videos/providers/videos_provider.dart';
import 'package:kavix_learning/shared/widgets/common.dart';

/// Asks for reason chips and an optional note. Returns null when cancelled.
Future<FeedbackChoice?> pickFeedback(
  BuildContext context,
  WidgetRef ref, {
  required String verdict,
  required String title,
  String? heading,
  bool inTopic = false,
}) async {
  final reasons = await ref.read(reasonsProvider.future);
  if (!context.mounted) return null;
  return showModalBottomSheet<FeedbackChoice>(
    context: context,
    isScrollControlled: true,
    builder: (ctx) => _FeedbackSheet(
      verdict: verdict,
      title: title,
      heading: heading ?? (verdict == 'up' ? 'What was good?' : 'What was off?'),
      chips: reasons.where((r) => r.verdict == verdict).toList(),
      inTopic: inTopic,
    ),
  );
}

/// Opens the sheet for [verdict], sends the choice and updates the lists. Returns the result, or null.
Future<FeedbackResult?> giveFeedback(
  BuildContext context,
  WidgetRef ref,
  PlayItem item, {
  required String verdict,
  String? topicId,
  String surface = 'mobile',
  double? watchedSeconds,
  String? heading,
}) async {
  final choice = await pickFeedback(context, ref,
      verdict: verdict, title: item.title, heading: heading, inTopic: topicId != null);
  if (choice == null || !context.mounted) return null;
  return sendFeedback(context, ref, item, choice,
      topicId: topicId, surface: surface, watchedSeconds: watchedSeconds);
}

/// "Doesn't match criteria": a dislike with the `no_match` reason, sent at once (no sheet). The server
/// hides the video and has the AI work out why it was a mismatch, so it stops picking videos like it.
Future<FeedbackResult?> markNoMatch(
  BuildContext context,
  WidgetRef ref,
  PlayItem item, {
  String? topicId,
  String surface = 'mobile',
}) =>
    sendFeedback(context, ref, item, const FeedbackChoice(verdict: 'down', reasons: ['no_match']),
        topicId: topicId, surface: surface);

/// Sends a choice and applies it to the local video list.
Future<FeedbackResult?> sendFeedback(
  BuildContext context,
  WidgetRef ref,
  PlayItem item,
  FeedbackChoice choice, {
  String? topicId,
  String surface = 'mobile',
  double? watchedSeconds,
}) async {
  FeedbackResult? result;
  final ok = await runGuarded(context, () async {
    result = await ref.read(apiServiceProvider).submitFeedback(
          item.videoId,
          choice,
          topicId: topicId,
          surface: surface,
          watchedSeconds: watchedSeconds,
        );
  });
  final r = result;
  if (!ok || r == null) return null;
  final videos = ref.read(videosProvider.notifier);
  final tid = r.topicId;
  if (r.verdict == 'down' && tid != null) ref.read(picksRefreshProvider.notifier).dislikeSent(tid);
  if (r.tunePrompt && tid != null && context.mounted) unawaited(askToTune(context, ref, tid));
  if (r.hidden) {
    if (r.reasons.contains('not_channel') && item.channelId != null) {
      videos.removeChannelLocal(item.channelId!);
      if (context.mounted) showMessage(context, 'Hidden: ${item.channelTitle ?? 'that channel'}');
    } else {
      videos.removeLocal(item.videoId);
      if (context.mounted) {
        showMessage(
            context,
            r.reasons.contains('no_match')
                ? "Got it: it doesn't match. The AI will steer away from videos like this."
                : 'Hidden');
      }
    }
  } else {
    videos.patchLocal(item.videoId, (v) => v.copyWith(verdict: r.verdict, reasons: r.reasons));
    if (context.mounted) showMessage(context, r.verdict == 'up' ? 'Thanks, more like this' : 'Thanks, less like this');
  }
  return r;
}

/// Takes the caller's verdict back.
Future<void> clearFeedback(BuildContext context, WidgetRef ref, PlayItem item) async {
  final ok = await runGuarded(context, () => ref.read(apiServiceProvider).removeFeedback(item.videoId),
      success: 'Feedback removed');
  if (ok) ref.read(videosProvider.notifier).patchLocal(item.videoId, (v) => v.copyWith(clearVerdict: true));
}

class _FeedbackSheet extends StatefulWidget {
  final String verdict;
  final String title;
  final String heading;
  final List<ReasonInfo> chips;
  final bool inTopic;

  const _FeedbackSheet({
    required this.verdict,
    required this.title,
    required this.heading,
    required this.chips,
    required this.inTopic,
  });

  @override
  State<_FeedbackSheet> createState() => _FeedbackSheetState();
}

class _FeedbackSheetState extends State<_FeedbackSheet> {
  final Set<String> _picked = {};
  final TextEditingController _note = TextEditingController();
  String _channelScope = 'global';

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(16, 12, 16, 12 + MediaQuery.of(context).viewInsets.bottom),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(widget.heading, style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 2),
              Text(widget.title, maxLines: 2, overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: cs.onSurfaceVariant, fontSize: 12)),
              const SizedBox(height: 12),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  for (final c in widget.chips)
                    FilterChip(
                      key: ValueKey('chip-${c.id}'),
                      label: Text(c.label),
                      selected: _picked.contains(c.id),
                      tooltip: c.scope == 'topic'
                          ? 'Applies to this topic'
                          : c.scope == 'global'
                              ? 'Applies everywhere'
                              : 'Hides it',
                      onSelected: (on) => setState(() => on ? _picked.add(c.id) : _picked.remove(c.id)),
                    ),
                ],
              ),
              if (_picked.contains('not_channel') && widget.inTopic) ...[
                const SizedBox(height: 8),
                SegmentedButton<String>(
                  segments: const [
                    ButtonSegment(value: 'global', label: Text('Hide everywhere')),
                    ButtonSegment(value: 'topic', label: Text('Only this topic')),
                  ],
                  selected: {_channelScope},
                  onSelectionChanged: (s) => setState(() => _channelScope = s.first),
                ),
              ],
              const SizedBox(height: 12),
              TextField(
                controller: _note,
                maxLength: 2000,
                maxLines: 2,
                minLines: 1,
                decoration: const InputDecoration(labelText: 'Anything else? (optional)'),
              ),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
                  const SizedBox(width: 8),
                  FilledButton(
                    key: const ValueKey('feedback-save'),
                    onPressed: () => Navigator.pop(
                      context,
                      FeedbackChoice(
                        verdict: widget.verdict,
                        reasons: _picked.toList(),
                        note: _note.text.trim().isEmpty ? null : _note.text.trim(),
                        channelScope: _channelScope,
                      ),
                    ),
                    child: const Text('Save'),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
