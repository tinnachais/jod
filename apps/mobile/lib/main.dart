import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api/jod_api.dart';
import 'state/app_state.dart';
import 'theme.dart';
import 'ui/home_shell.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final state = AppState(api: JodApi(), prefs: await SharedPreferences.getInstance());
  runApp(JodApp(state: state));
}

class JodApp extends StatelessWidget {
  const JodApp({super.key, required this.state, this.home});
  final AppState state;
  final Widget? home;

  @override
  Widget build(BuildContext context) {
    return AppScope(
      state: state,
      child: ListenableBuilder(
        listenable: state,
        builder: (context, _) => MaterialApp(
          title: 'จอด',
          debugShowCheckedModeBanner: false,
          theme: jodTheme(),
          locale: Locale(state.locale),
          supportedLocales: const [Locale('th'), Locale('en')],
          localizationsDelegates: GlobalMaterialLocalizations.delegates,
          home: home ?? const HomeShell(),
        ),
      ),
    );
  }
}
