import 'package:material_ui/material_ui.dart';

import 'api/models.dart';

/// Draft brand (Direction J). Lime is for accents only — never text on white.
class JodColors {
  static const forest = Color(0xFF0A4A3E);
  static const lime = Color(0xFFC5F04A);
  static const paper = Color(0xFFFAFBF9);
  static const ink = Color(0xFF14201D);
  static const muted = Color(0xFF5B6B66);
  static const line = Color(0xFFE6EAE7);
}

/// Status colours always come with a text label (state is never colour-only).
class StatusColors {
  const StatusColors(this.main, this.tint, this.text);
  final Color main;
  final Color tint;
  final Color text;

  static StatusColors of(AvailabilityState s) => switch (s) {
    AvailabilityState.available => const StatusColors(Color(0xFF16834B), Color(0xFFE3F3EA), Color(0xFF0E5E37)),
    AvailabilityState.limited => const StatusColors(Color(0xFFA65D00), Color(0xFFFBEBD6), Color(0xFF7A4400)),
    AvailabilityState.full => const StatusColors(Color(0xFFB42318), Color(0xFFFBE3E1), Color(0xFF8F1C13)),
    AvailabilityState.unknown => const StatusColors(Color(0xFF667085), Color(0xFFEEF0F3), Color(0xFF475467)),
  };
}

ThemeData jodTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: JodColors.forest,
    primary: JodColors.forest,
    secondary: JodColors.lime,
    surface: Colors.white,
  );
  return ThemeData(
    colorScheme: scheme,
    scaffoldBackgroundColor: JodColors.paper,
    fontFamilyFallback: const ['Noto Sans Thai', 'Sukhumvit Set', 'sans-serif'],
    appBarTheme: const AppBarTheme(
      backgroundColor: JodColors.paper,
      foregroundColor: JodColors.ink,
      elevation: 0,
      scrolledUnderElevation: 0,
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: JodColors.forest,
        foregroundColor: Colors.white,
        minimumSize: const Size.fromHeight(52),
        shape: const StadiumBorder(),
        textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: JodColors.forest,
        minimumSize: const Size(52, 52),
        shape: const StadiumBorder(),
        side: const BorderSide(color: JodColors.line, width: 1.5),
      ),
    ),
    chipTheme: const ChipThemeData(
      shape: StadiumBorder(),
      side: BorderSide(color: JodColors.line),
    ),
    navigationBarTheme: const NavigationBarThemeData(backgroundColor: Colors.white, indicatorColor: JodColors.lime),
    dividerTheme: const DividerThemeData(color: JodColors.line, space: 1),
  );
}
