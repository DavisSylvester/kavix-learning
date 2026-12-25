import 'package:flutter/material.dart';

/// Thumbs up / down. [verdict] is the current one (`up`, `down` or null).
class Thumbs extends StatelessWidget {
  final String? verdict;
  final void Function(String verdict) onPressed;
  final double size;

  /// "Doesn't match criteria": one tap, no sheet. Null hides the button.
  final VoidCallback? onNoMatch;

  const Thumbs({super.key, required this.verdict, required this.onPressed, this.size = 18, this.onNoMatch});

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    Widget button(String dir, IconData on, IconData off, String tip) => IconButton(
          key: ValueKey('thumb-$dir'),
          visualDensity: VisualDensity.compact,
          iconSize: size,
          tooltip: verdict == dir ? '$tip (tap to undo)' : tip,
          color: verdict == dir ? cs.primary : cs.onSurfaceVariant,
          icon: Icon(verdict == dir ? on : off),
          onPressed: () => onPressed(dir),
        );
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        button('up', Icons.thumb_up, Icons.thumb_up_alt_outlined, 'More like this'),
        button('down', Icons.thumb_down, Icons.thumb_down_alt_outlined, 'Not for me'),
        if (onNoMatch != null)
          IconButton(
            key: const ValueKey('no-match'),
            visualDensity: VisualDensity.compact,
            iconSize: size,
            tooltip: "Doesn't match criteria",
            color: cs.onSurfaceVariant,
            icon: const Icon(Icons.do_not_disturb_alt_outlined),
            onPressed: onNoMatch,
          ),
      ],
    );
  }
}
