import 'package:material_ui/material_ui.dart';

import '../../api/models.dart';
import '../../strings.dart';
import '../../theme.dart';
import 'availability.dart';

/// List row: letter avatar, name, distance · rate, availability line, badge.
class SiteTile extends StatelessWidget {
  const SiteTile({super.key, required this.site, required this.now, this.onTap});
  final SiteSummary site;
  final DateTime now;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final a = site.availability.at(now);
    final c = StatusColors.of(a.state);
    final meta = [s.distance(site.distanceMeters), site.rateLabel ?? ''].where((x) => x.isNotEmpty).join(' · ');
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
        child: Row(
          children: [
            CircleAvatar(
              radius: 22,
              backgroundColor: Colors.white,
              child: Text(
                site.name.characters.last,
                style: const TextStyle(color: JodColors.forest, fontWeight: FontWeight.w800),
              ),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    site.name,
                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16, color: JodColors.ink),
                  ),
                  if (meta.isNotEmpty) Text(meta, style: const TextStyle(color: JodColors.muted, fontSize: 13)),
                  Text(
                    s.availabilityHeadline(a),
                    style: TextStyle(color: c.text, fontSize: 13, fontWeight: FontWeight.w600),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            AvailabilityBadge(a),
          ],
        ),
      ),
    );
  }
}
