import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../api/jod_api.dart';

/// App-wide state: locale and guest favorites (stored on device until an explicit,
/// consented merge at sign-in — USER-01; sign-in itself is not built yet).
class AppState extends ChangeNotifier {
  AppState({required this.api, required SharedPreferences prefs})
    : _prefs = prefs,
      _locale = prefs.getString(_kLocale) ?? 'th',
      _favorites = (prefs.getStringList(_kFav) ?? const []).toSet();

  static const _kLocale = 'locale';
  static const _kFav = 'guest_favorites';

  final JodApi api;
  final SharedPreferences _prefs;
  String _locale;
  final Set<String> _favorites;

  String get locale => _locale;
  bool get isEnglish => _locale == 'en';
  Set<String> get favorites => Set.unmodifiable(_favorites);
  bool isFavorite(String siteId) => _favorites.contains(siteId);

  Future<void> setLocale(String l) async {
    if (l != 'th' && l != 'en') return;
    _locale = l;
    await _prefs.setString(_kLocale, l);
    notifyListeners();
  }

  Future<void> toggleFavorite(String siteId) async {
    if (!_favorites.remove(siteId)) _favorites.add(siteId);
    await _prefs.setStringList(_kFav, _favorites.toList()..sort());
    notifyListeners();
  }
}

class AppScope extends InheritedNotifier<AppState> {
  const AppScope({super.key, required AppState state, required super.child}) : super(notifier: state);

  static AppState of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<AppScope>()!.notifier!;
  static AppState read(BuildContext context) => context.getInheritedWidgetOfExactType<AppScope>()!.notifier!;
}
