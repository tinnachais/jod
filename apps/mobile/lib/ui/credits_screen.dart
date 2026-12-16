import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../strings.dart';
import '../theme.dart';

class CreditsScreen extends StatelessWidget {
  const CreditsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    Widget row(String title, String sub, [String? url]) => ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 6),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
      subtitle: Text(sub),
      trailing: url == null ? null : const Icon(Icons.chevron_right),
      onTap: url == null ? null : () => launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication),
    );
    return Scaffold(
      appBar: AppBar(title: Text(s.mapData)),
      body: ListView(
        children: [
          row(
            '© OpenStreetMap contributors',
            s.t('ข้อมูลถนน อาคาร และสถานที่ · สัญญาอนุญาต ODbL', 'Roads, buildings and places · ODbL'),
            'https://www.openstreetmap.org/copyright',
          ),
          const Divider(indent: 20, endIndent: 20),
          row(
            s.t('ข้อมูลที่จอดและที่ว่าง', 'Parking and availability data'),
            s.t('รวบรวมโดย JOD จากผู้ให้บริการลานจอดที่ยืนยันแล้ว', 'Collected by JOD from verified operators'),
          ),
          const Divider(indent: 20, endIndent: 20),
          Padding(
            padding: const EdgeInsets.all(20),
            child: Text(
              '${s.noGuarantee}. ${s.t('หากพบข้อมูลแผนที่ผิด แจ้งได้ที่ openstreetmap.org', 'Report map errors at openstreetmap.org')}',
              style: const TextStyle(color: JodColors.muted, fontSize: 13),
            ),
          ),
        ],
      ),
    );
  }
}
