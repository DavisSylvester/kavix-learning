import 'package:flutter/material.dart';

/// Colours for labels that have no fixed colour (video categories): picked from the label, so the
/// same category always gets the same colour.
const List<Color> kBadgePalette = [
  Color(0xFF3B82F6), // blue
  Color(0xFF8B5CF6), // violet
  Color(0xFF0EA5E9), // sky
  Color(0xFF14B8A6), // teal
  Color(0xFFF59E0B), // amber
  Color(0xFFEC4899), // pink
  Color(0xFF6366F1), // indigo
  Color(0xFF10B981), // emerald
];

Color badgeColorFor(String label) {
  var hash = 0;
  for (final unit in label.codeUnits) {
    hash = (hash * 31 + unit) & 0x7fffffff;
  }
  return kBadgePalette[hash % kBadgePalette.length];
}

/// A glass chip. On a card: a tinted translucent fill, a light rim and a colour dot or icon, with
/// ink-coloured text (passes AA). On media ([onMedia]): dark glass with white text, for overlays on a
/// thumbnail. Design: docs/design/mobile-glass-review.md.
class AppBadge extends StatelessWidget {
  final String label;
  final Color color;
  final IconData? icon;
  final bool onMedia;

  const AppBadge(this.label, {super.key, required this.color, this.icon, this.onMedia = false});

  @override
  Widget build(BuildContext context) {
    final hsl = HSLColor.fromColor(color);
    // Text in a deep shade of the chip colour: readable on the light tint, still clearly "that colour".
    final deep = hsl.withLightness((hsl.lightness * 0.55).clamp(0.0, 1.0)).toColor();
    final fg = onMedia ? Colors.white : deep;
    final radius = BorderRadius.circular(999);

    return Container(
      height: 24,
      padding: const EdgeInsets.symmetric(horizontal: 9),
      decoration: BoxDecoration(
        borderRadius: radius,
        gradient: onMedia
            ? LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [Colors.black.withValues(alpha: 0.38), Colors.black.withValues(alpha: 0.55)],
              )
            : LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [color.withValues(alpha: 0.10), color.withValues(alpha: 0.20)],
              ),
        border: Border.all(
          color: onMedia ? Colors.white.withValues(alpha: 0.28) : Colors.white.withValues(alpha: 0.85),
          width: 1,
        ),
        boxShadow: onMedia
            ? null
            : [BoxShadow(color: color.withValues(alpha: 0.14), blurRadius: 6, offset: const Offset(0, 2))],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null)
            Icon(icon, size: 13, color: onMedia ? Colors.white : color)
          else
            Container(
              width: 6,
              height: 6,
              decoration: BoxDecoration(shape: BoxShape.circle, color: color),
            ),
          const SizedBox(width: 5),
          Text(
            label,
            style: TextStyle(fontSize: 11.5, height: 1.1, fontWeight: FontWeight.w600, letterSpacing: 0.1, color: fg),
          ),
        ],
      ),
    );
  }
}
