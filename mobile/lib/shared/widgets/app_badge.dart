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

/// A small label drawn like a raised button: a coloured gradient body, a darker rim, a glossy
/// highlight on the top half and a soft shadow in the badge's own colour.
class AppBadge extends StatelessWidget {
  final String label;
  final Color color;
  final IconData? icon;

  const AppBadge(this.label, {super.key, required this.color, this.icon});

  @override
  Widget build(BuildContext context) {
    final hsl = HSLColor.fromColor(color);
    final top = hsl.withLightness((hsl.lightness + 0.12).clamp(0.0, 1.0)).toColor();
    final bottom = hsl.withLightness((hsl.lightness - 0.08).clamp(0.0, 1.0)).toColor();
    final rim = hsl.withLightness((hsl.lightness - 0.2).clamp(0.0, 1.0)).toColor();
    final radius = BorderRadius.circular(999);

    return DecoratedBox(
      // Layer 1: the drop shadow, tinted with the badge colour, plus a tight contact shadow.
      decoration: BoxDecoration(
        borderRadius: radius,
        boxShadow: [
          BoxShadow(color: color.withValues(alpha: 0.35), blurRadius: 6, offset: const Offset(0, 3)),
          BoxShadow(color: Colors.black.withValues(alpha: 0.18), blurRadius: 1, offset: const Offset(0, 1)),
        ],
      ),
      child: ClipRRect(
        borderRadius: radius,
        child: DecoratedBox(
          // Layer 2: the body, a top-to-bottom gradient inside a darker rim.
          decoration: BoxDecoration(
            borderRadius: radius,
            gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [top, bottom]),
            border: Border.all(color: rim, width: 1),
          ),
          child: Stack(
            children: [
              // Layer 3: the gloss, a white sheen over the top half.
              Positioned(
                left: 0,
                right: 0,
                top: 0,
                height: 9,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [Colors.white.withValues(alpha: 0.45), Colors.white.withValues(alpha: 0.0)],
                    ),
                  ),
                ),
              ),
              // Layer 4: the label, white with a slight drop so it reads as embossed.
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (icon != null) ...[
                      Icon(icon, size: 11, color: Colors.white),
                      const SizedBox(width: 3),
                    ],
                    Text(
                      label,
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 0.2,
                        color: Colors.white,
                        shadows: [Shadow(color: rim.withValues(alpha: 0.8), offset: const Offset(0, 1), blurRadius: 1)],
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
