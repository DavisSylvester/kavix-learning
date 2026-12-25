import 'dart:ui' as ui;

import 'package:flutter/material.dart';

/// Glass design tokens (see docs/design/mobile-glass-review.md).
class Glass {
  Glass._();

  static const double cardRadius = 24;
  static const double mediaRadius = 18;

  /// Ink colour for text on glass (passes AA on the white glass).
  static const Color ink = Color(0xFF15131A);
  static const Color inkSoft = Color(0xFF5E5A66);

  /// Ambient shadow tint: a deep violet reads as depth on the warm backdrop, where black reads as dirt.
  static const Color shadowTint = Color(0xFF2A1640);

  static List<BoxShadow> cardShadow = [
    BoxShadow(color: shadowTint.withValues(alpha: 0.10), blurRadius: 24, offset: const Offset(0, 10)),
    BoxShadow(color: Colors.black.withValues(alpha: 0.05), blurRadius: 2, offset: const Offset(0, 1)),
  ];

  static const LinearGradient cardFill = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xC7FFFFFF), Color(0x9EFFFFFF)],
  );

  /// The specular rim: bright where the light hits (top left), fading round the edge.
  static const LinearGradient rim = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xD9FFFFFF), Color(0x33FFFFFF), Color(0x66FFFFFF)],
    stops: [0, 0.55, 1],
  );
}

/// L0: the quiet colour field the glass sits on (brand red, violet and amber washes).
class GlassBackdrop extends StatelessWidget {
  final Widget child;

  const GlassBackdrop({super.key, required this.child});

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: const BoxDecoration(color: Color(0xFFF5F3F8)),
      child: Stack(
        children: [
          // Brand violet leads, amber (the play arrow) answers it, a soft rose keeps the warmth.
          const Positioned.fill(child: _Wash(alignment: Alignment(-1.1, -0.9), color: Color(0xFF5B3FE6), strength: 0.18)),
          const Positioned.fill(child: _Wash(alignment: Alignment(1.2, 0.0), color: Color(0xFFF59E0B), strength: 0.13)),
          const Positioned.fill(child: _Wash(alignment: Alignment(-0.7, 1.1), color: Color(0xFFFF6B8A), strength: 0.10)),
          Positioned.fill(child: child),
        ],
      ),
    );
  }
}

class _Wash extends StatelessWidget {
  final Alignment alignment;
  final Color color;
  final double strength;

  const _Wash({required this.alignment, required this.color, required this.strength});

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: DecoratedBox(
        decoration: BoxDecoration(
          gradient: RadialGradient(
            center: alignment,
            radius: 0.9,
            colors: [color.withValues(alpha: strength), color.withValues(alpha: 0)],
          ),
        ),
      ),
    );
  }
}

/// L1: a glass surface for content. Translucent fill, lit rim and soft tinted depth, without a
/// per-item blur (blur on every list card drops frames on mid-range phones).
class GlassCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final EdgeInsetsGeometry margin;
  final double radius;

  const GlassCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(10),
    this.margin = const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
    this.radius = Glass.cardRadius,
  });

  @override
  Widget build(BuildContext context) {
    final r = BorderRadius.circular(radius);
    return Padding(
      padding: margin,
      child: DecoratedBox(
        decoration: BoxDecoration(borderRadius: r, boxShadow: Glass.cardShadow, gradient: Glass.rim),
        child: Padding(
          // The 1 px of rim gradient that shows round the fill.
          padding: const EdgeInsets.all(1),
          child: DecoratedBox(
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(radius - 1),
              gradient: Glass.cardFill,
            ),
            child: Padding(padding: padding, child: child),
          ),
        ),
      ),
    );
  }
}

/// Real frosted glass for floating chrome (bars, mini player): blurs what scrolls underneath.
class GlassBar extends StatelessWidget {
  final Widget child;
  final BorderRadius borderRadius;
  final bool topRim;

  const GlassBar({super.key, required this.child, this.borderRadius = BorderRadius.zero, this.topRim = false});

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: borderRadius,
      child: BackdropFilter(
        filter: ui.ImageFilter.blur(sigmaX: 24, sigmaY: 24),
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: 0.62),
            border: topRim
                ? Border(top: BorderSide(color: Colors.white.withValues(alpha: 0.9)))
                : Border(bottom: BorderSide(color: Colors.white.withValues(alpha: 0.9))),
          ),
          child: child,
        ),
      ),
    );
  }
}

/// A round glass icon button (48 dp target).
class GlassIconButton extends StatelessWidget {
  final IconData icon;
  final String tooltip;
  final VoidCallback? onPressed;

  const GlassIconButton({super.key, required this.icon, required this.tooltip, this.onPressed});

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: Semantics(
        button: true,
        label: tooltip,
        excludeSemantics: true,
        child: InkResponse(
          onTap: onPressed,
          radius: 24,
          child: SizedBox(
            width: 48,
            height: 48,
            child: Center(
              child: Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: const LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Color(0xF2FFFFFF), Color(0xBFFFFFFF)],
                  ),
                  border: Border.all(color: Colors.white, width: 1),
                  boxShadow: [BoxShadow(color: Glass.shadowTint.withValues(alpha: 0.10), blurRadius: 10, offset: const Offset(0, 3))],
                ),
                child: Icon(icon, size: 20, color: Glass.ink),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
