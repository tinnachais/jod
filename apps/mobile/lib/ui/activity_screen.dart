import 'package:material_ui/material_ui.dart';

import '../strings.dart';
import '../theme.dart';

/// Reports need sign-in (not built yet); this is the honest empty state.
class ActivityScreen extends StatelessWidget {
  const ActivityScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    return Scaffold(
      appBar: AppBar(
        title: Text(s.activity, style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800)),
        centerTitle: false,
      ),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.history, size: 40, color: JodColors.muted),
              const SizedBox(height: 12),
              Text(s.activityEmpty, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
              const SizedBox(height: 6),
              Text(
                s.t(
                  'รายงานปัญหาและประวัติจะแสดงที่นี่หลังเข้าสู่ระบบ',
                  'Your reports and history will appear here after sign-in',
                ),
                textAlign: TextAlign.center,
                style: const TextStyle(color: JodColors.muted),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
