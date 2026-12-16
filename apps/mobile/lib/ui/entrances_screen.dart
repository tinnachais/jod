import 'dart:io' show Platform;

import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api/models.dart';
import '../config.dart';
import '../strings.dart';
import '../theme.dart';
import 'navigation.dart';
import 'osm_attribution.dart';

/// Pick the exact entrance; navigation goes to its coordinates, not the building centre (SITE-01).
class EntrancesScreen extends StatefulWidget {
  const EntrancesScreen({super.key, required this.detail});
  final SiteDetail detail;

  @override
  State<EntrancesScreen> createState() => _EntrancesScreenState();
}

class _EntrancesScreenState extends State<EntrancesScreen> {
  int _i = 0;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final es = widget.detail.entrances;
    final chosen = es[_i];
    return Scaffold(
      appBar: AppBar(title: Text(s.chooseEntrance)),
      body: ListView(
        children: [
          SizedBox(
            height: 220,
            child: Stack(
              children: [
                FlutterMap(
                  options: MapOptions(
                    initialCenter: LatLng(chosen.point.lat, chosen.point.lng),
                    initialZoom: 17,
                    interactionOptions: const InteractionOptions(flags: InteractiveFlag.pinchZoom | InteractiveFlag.drag),
                  ),
                  children: [
                    TileLayer(urlTemplate: AppConfig.tileUrl, userAgentPackageName: 'guru.jod.app'),
                    MarkerLayer(
                      markers: [
                        for (var i = 0; i < es.length; i++)
                          Marker(
                            point: LatLng(es[i].point.lat, es[i].point.lng),
                            width: 34,
                            height: 34,
                            child: GestureDetector(
                              onTap: () => setState(() => _i = i),
                              child: CircleAvatar(
                                backgroundColor: i == _i ? JodColors.forest : Colors.white,
                                child: Text(
                                  '${i + 1}',
                                  style: TextStyle(
                                    color: i == _i ? JodColors.lime : JodColors.forest,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ],
                ),
                const Positioned(left: 8, bottom: 8, child: MapAttribution()),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
            child: Text(
              s.t('เลือกประตูที่จะเข้า แอปนำทางจะพาไปถึงประตูนี้', 'Choose your gate — navigation will take you to it'),
              style: const TextStyle(color: JodColors.muted),
            ),
          ),
          for (var i = 0; i < es.length; i++)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 6),
              child: Material(
                color: Colors.white,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(18),
                  side: BorderSide(color: i == _i ? JodColors.forest : JodColors.line, width: i == _i ? 2 : 1),
                ),
                child: ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                  onTap: () => setState(() => _i = i),
                  leading: CircleAvatar(
                    backgroundColor: i == _i ? JodColors.forest : JodColors.paper,
                    child: Text(
                      '${i + 1}',
                      style: TextStyle(color: i == _i ? JodColors.lime : JodColors.forest, fontWeight: FontWeight.w800),
                    ),
                  ),
                  title: Text(es[i].name, style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text(
                    [
                      _dir(s, es[i].direction),
                      if (es[i].clearanceCm != null)
                        s.t(
                          'สูงไม่เกิน ${(es[i].clearanceCm! / 100).toStringAsFixed(1)} ม.',
                          'max ${(es[i].clearanceCm! / 100).toStringAsFixed(1)} m',
                        ),
                      if (es[i].notes != null) es[i].notes!,
                    ].join(' · '),
                  ),
                ),
              ),
            ),
        ],
      ),
      bottomNavigationBar: SafeArea(
        minimum: const EdgeInsets.fromLTRB(20, 8, 20, 12),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            FilledButton.icon(
              onPressed: () => openNavigation(chosen.point),
              icon: const Icon(Icons.navigation_outlined),
              label: Text(Platform.isIOS ? s.openInAppleMaps : s.openInGoogleMaps),
            ),
            if (Platform.isIOS) ...[
              const SizedBox(height: 8),
              OutlinedButton(
                style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
                onPressed: () => launchUrl(googleMapsUri(chosen.point), mode: LaunchMode.externalApplication),
                child: Text(s.openInGoogleMaps),
              ),
            ],
          ],
        ),
      ),
    );
  }

  String _dir(S s, String d) => switch (d) {
    'entry' => s.t('ทางเข้าอย่างเดียว', 'entry only'),
    'exit' => s.t('ทางออกอย่างเดียว', 'exit only'),
    _ => s.t('เข้า-ออก', 'entry & exit'),
  };
}
