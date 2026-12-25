import 'package:flutter/material.dart';

const Color kPrimaryRed = Color(0xFFDC3545);

/// Brand accent, from the Kavix mark (violet) and its play arrow (amber). Red is for "Not for me" and errors.
const Color kBrandViolet = Color(0xFF5B3FE6);
const Color kBrandAmber = Color(0xFFF59E0B);
const Color kBackground = Color(0xFFF8F9FA);
const Color kSuccessGreen = Color(0xFF28A745);
const Color kWarningYellow = Color(0xFFFFC107);
const Color kDangerRed = Color(0xFFDC3545);
const Color kMutedGray = Color(0xFF6C757D);

ThemeData buildAppTheme() {
  return ThemeData(
    useMaterial3: true,
    colorScheme: ColorScheme.fromSeed(
      seedColor: kBrandViolet,
      brightness: Brightness.light,
    ).copyWith(
      primary: kBrandViolet,
      tertiary: kBrandAmber,
      surface: kBackground,
    ),
    // Glass design (docs/design/mobile-glass-review.md): screens are transparent over the colour
    // backdrop (GlassBackdrop in main.dart); chrome is translucent white with ink text; red is the accent.
    scaffoldBackgroundColor: Colors.transparent,
    appBarTheme: const AppBarTheme(
      backgroundColor: Color(0x8CFFFFFF),
      foregroundColor: Color(0xFF15131A),
      elevation: 0,
      scrolledUnderElevation: 0,
      surfaceTintColor: Colors.transparent,
      centerTitle: false,
      titleTextStyle: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, letterSpacing: -0.6, color: Color(0xFF15131A)),
    ),
    cardTheme: CardThemeData(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(22),
        side: const BorderSide(color: Color(0xE6FFFFFF)),
      ),
      color: const Color(0xC2FFFFFF),
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: Colors.transparent,
      elevation: 0,
      surfaceTintColor: Colors.transparent,
      indicatorColor: kBrandViolet.withValues(alpha: 0.14),
      labelTextStyle: WidgetStateProperty.resolveWith(
        (states) => TextStyle(
          fontSize: 12,
          fontWeight: states.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500,
          color: states.contains(WidgetState.selected) ? const Color(0xFF15131A) : const Color(0xFF5E5A66),
        ),
      ),
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(
          color: states.contains(WidgetState.selected) ? kBrandViolet : const Color(0xFF5E5A66),
        ),
      ),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: kPrimaryRed,
        foregroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(6)),
      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      isDense: true,
    ),
    chipTheme: const ChipThemeData(
      padding: EdgeInsets.symmetric(horizontal: 6, vertical: 2),
    ),
    bottomNavigationBarTheme: const BottomNavigationBarThemeData(
      selectedItemColor: kPrimaryRed,
      unselectedItemColor: kMutedGray,
      backgroundColor: Colors.white,
      elevation: 8,
    ),
  );
}
