import 'dart:io' show Platform;

/// Build-time configuration (`--dart-define`). Nothing here is a secret.
class AppConfig {
  /// JOD API base, e.g. https://api.jod.guru/v1. Defaults to a local dev API
  /// (Android emulator reaches the host via 10.0.2.2).
  static String get apiBase {
    const v = String.fromEnvironment('JOD_API_BASE');
    if (v.isNotEmpty) return v;
    return Platform.isAndroid ? 'http://10.0.2.2:3000/v1' : 'http://localhost:3000/v1';
  }

  /// Raster tile template. The default OSM tile server is for development only
  /// (OSM tile usage policy); production must use the chosen provider — see docs/DECISIONS.md.
  static const tileUrl = String.fromEnvironment('JOD_TILE_URL', defaultValue: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png');

  static const tileAttribution = String.fromEnvironment('JOD_TILE_ATTRIBUTION', defaultValue: '© OpenStreetMap');

  /// Fallback map centre when location is not shared (Siam, Bangkok).
  static const fallbackLat = 13.7456;
  static const fallbackLng = 100.5340;
}
