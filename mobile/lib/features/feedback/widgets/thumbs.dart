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

/// The glass feedback capsule on a video card: 👍 | 👎 | ⊘ Not a match, as one grouped control
/// (docs/design/mobile-glass-review.md). The chosen verdict fills its segment with a tint.
/// Accessibility labels match [Thumbs] ("More like this", "Not for me", "Doesn't match criteria").
class FeedbackCapsule extends StatelessWidget {
  final String? verdict;
  final void Function(String verdict) onPressed;
  final VoidCallback? onNoMatch;

  /// Labels (read by screen readers; shown as text when [showText]). The player uses "Like".
  final String upLabel;
  final String downLabel;
  final String noMatchLabel;
  final bool showText;

  const FeedbackCapsule({
    super.key,
    required this.verdict,
    required this.onPressed,
    this.onNoMatch,
    this.upLabel = 'More like this',
    this.downLabel = 'Not for me',
    this.noMatchLabel = "Doesn't match criteria",
    this.showText = false,
  });

  static const Color _up = Color(0xFF5B3FE6);
  static const Color _down = Color(0xFFDC3545);

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 44,
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(999),
        gradient: const LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Color(0xF2FFFFFF), Color(0xC7FFFFFF)],
        ),
        border: Border.all(color: Colors.white, width: 1),
        boxShadow: [
          BoxShadow(color: const Color(0xFF2A1640).withValues(alpha: 0.10), blurRadius: 12, offset: const Offset(0, 4)),
        ],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          _segment(
            key: const ValueKey('thumb-up'),
            label: verdict == 'up' ? '$upLabel (tap to undo)' : upLabel,
            text: showText ? upLabel : null,
            icon: verdict == 'up' ? Icons.thumb_up : Icons.thumb_up_alt_outlined,
            active: verdict == 'up',
            tint: _up,
            onTap: () => onPressed('up'),
          ),
          _segment(
            key: const ValueKey('thumb-down'),
            label: verdict == 'down' ? '$downLabel (tap to undo)' : downLabel,
            text: showText ? downLabel : null,
            icon: verdict == 'down' ? Icons.thumb_down : Icons.thumb_down_alt_outlined,
            active: verdict == 'down',
            tint: _down,
            onTap: () => onPressed('down'),
          ),
          if (onNoMatch != null) ...[
            Container(width: 1, height: 22, margin: const EdgeInsets.symmetric(horizontal: 3), color: const Color(0x1F15131A)),
            _segment(
              key: const ValueKey('no-match'),
              label: noMatchLabel,
              icon: Icons.do_not_disturb_alt_outlined,
              text: 'Not a match',
              active: false,
              tint: _down,
              onTap: onNoMatch!,
            ),
          ],
        ],
      ),
    );
  }

  Widget _segment({
    required Key key,
    required String label,
    required IconData icon,
    required bool active,
    required Color tint,
    required VoidCallback onTap,
    String? text,
  }) {
    const ink = Color(0xFF15131A);
    return Tooltip(
      key: key,
      message: label,
      child: Semantics(
        button: true,
        label: label,
        excludeSemantics: true,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(999),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 180),
            curve: Curves.easeOutCubic,
            constraints: const BoxConstraints(minWidth: 48),
            height: 36,
            padding: EdgeInsets.symmetric(horizontal: text == null ? 0 : 12),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(999),
              color: active ? tint.withValues(alpha: 0.14) : Colors.transparent,
              border: Border.all(color: active ? tint.withValues(alpha: 0.35) : Colors.transparent),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(icon, size: 19, color: active ? tint : ink.withValues(alpha: 0.78)),
                if (text != null) ...[
                  const SizedBox(width: 6),
                  Text(text, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: ink.withValues(alpha: 0.82))),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
