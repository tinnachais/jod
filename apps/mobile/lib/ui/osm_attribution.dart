import 'package:material_ui/material_ui.dart';

import '../config.dart';
import 'credits_screen.dart';

/// Always-visible map attribution (ODbL). Taps through to the full credits.
class MapAttribution extends StatelessWidget {
  const MapAttribution({super.key});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const CreditsScreen())),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.85), borderRadius: BorderRadius.circular(6)),
        child: const Text(AppConfig.tileAttribution, style: TextStyle(fontSize: 11, color: Color(0xFF344054))),
      ),
    );
  }
}
