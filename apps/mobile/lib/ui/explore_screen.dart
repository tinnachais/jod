import 'dart:async';

import 'package:flutter_map/flutter_map.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';

import '../api/jod_api.dart';
import '../api/models.dart';
import '../config.dart';
import '../state/app_state.dart';
import '../strings.dart';
import '../theme.dart';
import 'detail_screen.dart';
import 'osm_attribution.dart';
import 'search_screen.dart';
import 'widgets/availability.dart';
import 'widgets/site_tile.dart';

/// Map-first discovery: pill search, filter chips, round markers with counts, selected-site sheet.
class ExploreScreen extends StatefulWidget {
  const ExploreScreen({super.key});

  @override
  State<ExploreScreen> createState() => _ExploreScreenState();
}

class _ExploreScreenState extends State<ExploreScreen> {
  final _map = MapController();
  MapResult _result = const MapResult([], []);
  SiteFilters _filters = const SiteFilters();
  String? _selectedId;
  bool _loading = false;
  bool _error = false;
  bool _showList = false;
  LatLng? _me;
  Timer? _debounce;
  Timer? _poll;
  DateTime _now = DateTime.now();

  @override
  void initState() {
    super.initState();
    // Fallback polling (API.md "Live channel"): refresh the viewport every 60 s; re-render every
    // 15 s so readings expire at freshUntil even without new data (LIVE-04).
    _poll = Timer.periodic(const Duration(seconds: 15), (t) {
      setState(() => _now = DateTime.now());
      if (t.tick % 4 == 0) _load();
    });
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _poll?.cancel();
    super.dispose();
  }

  void _scheduleLoad() {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), _load);
  }

  Future<void> _load() async {
    if (!mounted) return;
    final app = AppScope.read(context);
    final cam = _map.camera;
    final b = cam.visibleBounds;
    setState(() => _loading = true);
    try {
      final r = await app.api.map(
        minLng: b.west,
        minLat: b.south,
        maxLng: b.east,
        maxLat: b.north,
        zoom: cam.zoom.floor().clamp(0, 22),
        locale: app.locale,
        filters: _filters,
      );
      if (!mounted) return;
      setState(() {
        _result = r;
        _error = false;
        _now = DateTime.now();
      });
    } on ApiException catch (e) {
      // Out-of-area/too-large viewports are expected while zoomed out: just show nothing.
      if (mounted) setState(() => _error = e.status >= 500);
    } catch (_) {
      if (mounted) setState(() => _error = true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  /// Location is requested only when the user taps the button (explicit consent, DISC-02).
  Future<void> _locate() async {
    final s = S.of(context);
    final messenger = ScaffoldMessenger.of(context);
    try {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
        messenger.showSnackBar(SnackBar(content: Text(s.locationDenied)));
        return;
      }
      final pos = await Geolocator.getCurrentPosition();
      final me = LatLng(pos.latitude, pos.longitude);
      setState(() => _me = me);
      _map.move(me, 16);
      _scheduleLoad();
    } catch (_) {
      messenger.showSnackBar(SnackBar(content: Text(s.locationDenied)));
    }
  }

  SiteSummary? get _selected {
    for (final s in _result.sites) {
      if (s.id == _selectedId) return s;
    }
    return null;
  }

  void _openDetail(String id) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => DetailScreen(siteId: id)));

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final selected = _selected;
    final pad = MediaQuery.paddingOf(context);
    return Scaffold(
      body: Stack(
        children: [
          FlutterMap(
            mapController: _map,
            options: MapOptions(
              initialCenter: const LatLng(AppConfig.fallbackLat, AppConfig.fallbackLng),
              initialZoom: 15.5,
              minZoom: 6,
              maxZoom: 19,
              interactionOptions: const InteractionOptions(flags: InteractiveFlag.all & ~InteractiveFlag.rotate),
              onMapReady: _load,
              onMapEvent: (e) {
                if (e is MapEventMoveEnd ||
                    e is MapEventFlingAnimationEnd ||
                    e is MapEventDoubleTapZoomEnd ||
                    e is MapEventScrollWheelZoom) {
                  _scheduleLoad();
                }
              },
              onTap: (_, _) => setState(() => _selectedId = null),
            ),
            children: [
              TileLayer(urlTemplate: AppConfig.tileUrl, userAgentPackageName: 'guru.jod.app', maxNativeZoom: 19),
              MarkerLayer(
                markers: [
                  for (final c in _result.clusters)
                    Marker(
                      point: LatLng(c.point.lat, c.point.lng),
                      width: 48,
                      height: 48,
                      child: GestureDetector(
                        onTap: () => _map.move(LatLng(c.point.lat, c.point.lng), _map.camera.zoom + 2),
                        child: Semantics(
                          button: true,
                          label: s.t('${c.count} ที่จอด ซูมเข้า', '${c.count} places, zoom in'),
                          child: Container(
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: JodColors.forest,
                              shape: BoxShape.circle,
                              border: Border.all(color: Colors.white, width: 3),
                            ),
                            child: Text(
                              '${c.count}',
                              style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800),
                            ),
                          ),
                        ),
                      ),
                    ),
                  for (final site in _result.sites)
                    Marker(
                      point: LatLng(site.point.lat, site.point.lng),
                      width: 70,
                      height: 76,
                      child: GestureDetector(
                        onTap: () => setState(() => _selectedId = site.id),
                        child: Semantics(
                          button: true,
                          label: '${site.name}, ${s.availabilityHeadline(site.availability.at(_now))}',
                          child: SiteMarker(a: site.availability.at(_now), selected: site.id == _selectedId),
                        ),
                      ),
                    ),
                  if (_me != null)
                    Marker(
                      point: _me!,
                      width: 22,
                      height: 22,
                      child: Container(
                        decoration: BoxDecoration(
                          color: const Color(0xFF2E90FA),
                          shape: BoxShape.circle,
                          border: Border.all(color: Colors.white, width: 3),
                        ),
                      ),
                    ),
                ],
              ),
            ],
          ),
          // Search pill + chips
          Positioned(
            top: pad.top + 10,
            left: 16,
            right: 16,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Material(
                  color: Colors.white,
                  elevation: 3,
                  shadowColor: const Color(0x33000000),
                  shape: const StadiumBorder(),
                  child: InkWell(
                    customBorder: const StadiumBorder(),
                    onTap: () =>
                        Navigator.of(context)
                            .push(MaterialPageRoute<void>(builder: (_) => SearchScreen(near: _me ?? _map.camera.center))),
                    child: SizedBox(
                      height: 56,
                      child: Row(
                        children: [
                          const SizedBox(width: 10),
                          Container(
                            width: 36,
                            height: 36,
                            decoration: BoxDecoration(color: JodColors.forest, borderRadius: BorderRadius.circular(10)),
                            child: const Icon(Icons.location_on, color: JodColors.lime, size: 22),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Text(s.searchHint, style: const TextStyle(color: JodColors.muted, fontSize: 16)),
                          ),
                          if (_loading)
                            const Padding(
                              padding: EdgeInsets.only(right: 16),
                              child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)),
                            ),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                SizedBox(
                  height: 40,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    children: [
                      _chip(
                        s.availableNow,
                        Icons.directions_car_outlined,
                        _filters.availableOnly,
                        (v) => _filters = _filters.copyWith(availableOnly: v),
                      ),
                      _chip(s.openNow, Icons.schedule, _filters.openOnly, (v) => _filters = _filters.copyWith(openOnly: v)),
                      _chip(s.ev, Icons.bolt, _filters.evOnly, (v) => _filters = _filters.copyWith(evOnly: v)),
                      _chip(
                        s.accessible,
                        Icons.accessible,
                        _filters.accessibleOnly,
                        (v) => _filters = _filters.copyWith(accessibleOnly: v),
                      ),
                    ],
                  ),
                ),
                if (_error)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Material(
                      color: const Color(0xFFFBE3E1),
                      shape: const StadiumBorder(),
                      child: ListTile(
                        dense: true,
                        title: Text(s.loadFailed),
                        trailing: TextButton(onPressed: _load, child: Text(s.retry)),
                      ),
                    ),
                  ),
              ],
            ),
          ),
          // Locate + list toggle + attribution
          Positioned(
            right: 16,
            bottom: (selected != null ? 250 : 24),
            child: Column(
              children: [
                _roundButton(Icons.list, s.list, () => setState(() => _showList = true)),
                const SizedBox(height: 10),
                _roundButton(Icons.near_me_outlined, s.nearMe, _locate),
              ],
            ),
          ),
          Positioned(left: 12, bottom: (selected != null ? 250 : 24), child: const MapAttribution()),
          if (selected != null)
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: _SelectedSheet(site: selected, now: _now, onOpen: _openDetail),
            ),
          if (_showList)
            Positioned.fill(
              child: _ListOverlay(
                sites: _result.sites,
                now: _now,
                onClose: () => setState(() => _showList = false),
                onOpen: _openDetail,
              ),
            ),
        ],
      ),
    );
  }

  Widget _chip(String label, IconData icon, bool on, void Function(bool) set) => Padding(
    padding: const EdgeInsets.only(right: 8),
    child: FilterChip(
      avatar: Icon(icon, size: 18, color: on ? Colors.white : JodColors.forest),
      label: Text(label),
      selected: on,
      showCheckmark: false,
      backgroundColor: Colors.white,
      selectedColor: JodColors.forest,
      labelStyle: TextStyle(color: on ? Colors.white : JodColors.ink, fontWeight: FontWeight.w600),
      onSelected: (v) {
        setState(() => set(v));
        _load();
      },
    ),
  );

  Widget _roundButton(IconData icon, String label, VoidCallback onTap) => Material(
    color: Colors.white,
    shape: const CircleBorder(side: BorderSide(color: JodColors.line, width: 1.5)),
    elevation: 2,
    child: IconButton(
      tooltip: label,
      onPressed: onTap,
      icon: Icon(icon, color: JodColors.forest),
      iconSize: 24,
      padding: const EdgeInsets.all(12),
    ),
  );
}

class _SelectedSheet extends StatelessWidget {
  const _SelectedSheet({required this.site, required this.now, required this.onOpen});
  final SiteSummary site;
  final DateTime now;
  final void Function(String id) onOpen;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final app = AppScope.of(context);
    final fav = app.isFavorite(site.id);
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 10, 20, 16),
      decoration: const BoxDecoration(
        color: JodColors.paper,
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
        boxShadow: [BoxShadow(color: Color(0x22000000), blurRadius: 16)],
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Center(
            child: Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(color: JodColors.line, borderRadius: BorderRadius.circular(4)),
            ),
          ),
          const SizedBox(height: 12),
          GestureDetector(
            onTap: () => onOpen(site.id),
            child: Text(
              site.name,
              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: JodColors.ink),
            ),
          ),
          Text(
            [s.distance(site.distanceMeters), site.rateLabel ?? ''].where((x) => x.isNotEmpty).join(' · '),
            style: const TextStyle(color: JodColors.muted),
          ),
          const SizedBox(height: 10),
          AvailabilityBlock(site.availability.at(now), now: now),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: FilledButton.icon(
                  onPressed: () => onOpen(site.id),
                  icon: const Icon(Icons.navigation_outlined),
                  label: Text(s.navigate),
                ),
              ),
              const SizedBox(width: 10),
              OutlinedButton(
                onPressed: () => app.toggleFavorite(site.id),
                child: Icon(fav ? Icons.bookmark : Icons.bookmark_border, semanticLabel: s.saved),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _ListOverlay extends StatelessWidget {
  const _ListOverlay({required this.sites, required this.now, required this.onClose, required this.onOpen});
  final List<SiteSummary> sites;
  final DateTime now;
  final VoidCallback onClose;
  final void Function(String id) onOpen;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    return Material(
      color: JodColors.paper,
      child: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 8, 4),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      s.t('ที่จอดในแผนที่นี้', 'Parking in this area'),
                      style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800),
                    ),
                  ),
                  TextButton.icon(onPressed: onClose, icon: const Icon(Icons.map_outlined), label: Text(s.map)),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: Align(
                alignment: Alignment.centerLeft,
                child: Text(s.noGuarantee, style: const TextStyle(color: JodColors.muted, fontSize: 12)),
              ),
            ),
            Expanded(
              child: sites.isEmpty
                  ? Center(child: Text(s.noResults))
                  : ListView.separated(
                      itemCount: sites.length,
                      separatorBuilder: (_, _) => const Divider(indent: 20, endIndent: 20),
                      itemBuilder: (_, i) => SiteTile(site: sites[i], now: now, onTap: () => onOpen(sites[i].id)),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
