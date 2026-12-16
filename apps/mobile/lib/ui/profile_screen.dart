import 'package:material_ui/material_ui.dart';

import '../state/app_state.dart';
import '../strings.dart';
import '../theme.dart';
import 'credits_screen.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final app = AppScope.of(context);
    Widget row(IconData icon, String title, {String? value, VoidCallback? onTap}) => ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 4),
      leading: CircleAvatar(
        backgroundColor: Colors.white,
        child: Icon(icon, color: JodColors.forest, size: 20),
      ),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (value != null) Text(value, style: const TextStyle(color: JodColors.muted)),
          const Icon(Icons.chevron_right, color: JodColors.muted),
        ],
      ),
      onTap: onTap,
    );
    return Scaffold(
      appBar: AppBar(
        title: Text(s.profile, style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800)),
        centerTitle: false,
      ),
      body: ListView(
        children: [
          ListTile(
            contentPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
            leading: Container(
              width: 48,
              height: 48,
              decoration: BoxDecoration(color: JodColors.forest, borderRadius: BorderRadius.circular(14)),
              child: const Icon(Icons.location_on, color: JodColors.lime),
            ),
            title: Text(s.guest, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18)),
            subtitle: Text(s.guestSub),
          ),
          const Divider(indent: 20, endIndent: 20),
          row(
            Icons.language,
            s.language,
            value: app.isEnglish ? 'English' : 'ไทย',
            onTap: () => app.setLocale(app.isEnglish ? 'th' : 'en'),
          ),
          const Divider(indent: 20, endIndent: 20),
          row(
            Icons.map_outlined,
            s.mapData,
            value: 'OpenStreetMap',
            onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const CreditsScreen())),
          ),
          const Divider(indent: 20, endIndent: 20),
          Padding(
            padding: const EdgeInsets.all(20),
            child: Text(
              s.t(
                'เข้าสู่ระบบ การแจ้งเตือน และส่วนสำหรับเจ้าของลานจอด จะเปิดในเวอร์ชันถัดไป',
                'Sign-in, notifications and the operator area are coming in a later build',
              ),
              style: const TextStyle(color: JodColors.muted, fontSize: 13),
            ),
          ),
        ],
      ),
    );
  }
}
