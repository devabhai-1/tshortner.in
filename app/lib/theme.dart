import 'package:flutter/material.dart';

/// Shared look: black MX-style surface, amber accent, white text.
class AppTheme {
  static const Color bg = Color(0xFF000000);
  static const Color bg2 = Color(0xFF141414);
  static const Color cardBg = Color(0xFF1E232B);
  static const Color accent = Color(0xFFFFC400);
  static const Color accentDark = Color(0xFFE6A800);
  static const Color textPrimary = Color(0xFFFFFFFF);
  static const Color textSecondary = Color(0xB3FFFFFF);

  static ThemeData material() {
    final base = ThemeData(
      brightness: Brightness.dark,
      scaffoldBackgroundColor: bg,
      colorScheme: ColorScheme.fromSeed(
        seedColor: accent,
        brightness: Brightness.dark,
        surface: bg2,
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: bg2,
        elevation: 0,
        centerTitle: false,
        titleTextStyle: TextStyle(
          color: textPrimary,
          fontSize: 18,
          fontWeight: FontWeight.w700,
        ),
        iconTheme: IconThemeData(color: textPrimary),
      ),
      useMaterial3: true,
    );
    return base;
  }

  /// A rounded box for icons, matching bg_round_box in the Java app.
  static BoxDecoration iconBox() => BoxDecoration(
        color: bg2,
        borderRadius: BorderRadius.circular(10),
      );

  /// The little pill chip for sizes/counts, matching bg_chip.
  static BoxDecoration chip() => BoxDecoration(
        color: const Color(0x33FFFFFF),
        borderRadius: BorderRadius.circular(20),
      );
}
