import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../state/app_state.dart';
import '../strings.dart';
import '../theme.dart';
import 'entrances_screen.dart';
import 'widgets/availability.dart';

class DetailScreen extends StatefulWidget {
  const DetailScreen({super.key, required this.siteId});
  final String siteId;

  @override
  State<DetailScreen> createState() => _DetailScreenState();
}

class _DetailScreenState extends State<DetailScreen> {
  SiteDetail? _d;
  Availability? _live;
  Object? _error;
  Timer? _poll;
  DateTime _now = DateTime.now();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
    // Active detail polls availability every 30 s (API.md fallback polling).
    _poll = Timer.periodic(const Duration(seconds: 30), (_) => _refreshAvailability());
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    final app = AppScope.read(context);
    setState(() => _error = null);
    try {
      final d = await app.api.detail(widget.siteId, locale: app.locale);
      if (mounted) {
        setState(() {
          _d = d;
          _live = d.summary.availability;
          _now = DateTime.now();
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  Future<void> _refreshAvailability() async {
    try {
      final a = await AppScope.read(context).api.availability(widget.siteId);
      if (mounted) {
        setState(() {
          _live = a;
          _now = DateTime.now();
        });
      }
    } catch (_) {
      if (mounted) setState(() => _now = DateTime.now()); // still expire locally
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final app = AppScope.of(context);
    final d = _d;
    return Scaffold(
      appBar: AppBar(
        actions: [
          if (d != null)
            IconButton(
              tooltip: s.saved,
              onPressed: () => app.toggleFavorite(widget.siteId),
              icon: Icon(app.isFavorite(widget.siteId) ? Icons.bookmark : Icons.bookmark_border, color: JodColors.forest),
            ),
        ],
      ),
      body: d == null
          ? Center(
              child: _error == null
                  ? const CircularProgressIndicator()
                  : TextButton(onPressed: _load, child: Text('${s.loadFailed} · ${s.retry}')),
            )
          : RefreshIndicator(onRefresh: _load, child: _body(context, d)),
      bottomNavigationBar: d == null
          ? null
          : SafeArea(
              minimum: const EdgeInsets.fromLTRB(20, 8, 20, 12),
              child: FilledButton.icon(
                onPressed: d.entrances.isEmpty
                    ? null
                    : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => EntrancesScreen(detail: d))),
                icon: const Icon(Icons.navigation_outlined),
                label: Text(s.chooseEntranceAndGo),
              ),
            ),
    );
  }

  Widget _body(BuildContext context, SiteDetail d) {
    final s = S.of(context);
    final site = d.summary;
    final a = (_live ?? site.availability).at(_now);
    Widget section(String title) => Padding(
      padding: const EdgeInsets.fromLTRB(20, 22, 20, 6),
      child: Text(
        title,
        style: const TextStyle(fontWeight: FontWeight.w800, color: JodColors.muted, fontSize: 13),
      ),
    );
    Widget kv(String k, String v, [String? sub]) => Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 96,
            child: Text(k, style: const TextStyle(color: JodColors.muted)),
          ),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(v, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                if (sub != null && sub.isNotEmpty) Text(sub, style: const TextStyle(color: JodColors.muted, fontSize: 13)),
              ],
            ),
          ),
        ],
      ),
    );
    final opState = switch (site.operatingState) {
      OperatingState.open => s.open,
      OperatingState.closed => s.closed,
      OperatingState.unknown => s.hoursUnknown,
    };
    final all24 = d.hours.length == 7 && d.hours.every((h) => h.is24h);
    return ListView(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                site.name,
                style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: JodColors.ink),
              ),
              if (site.address != null) Text(site.address!, style: const TextStyle(color: JodColors.muted)),
              const SizedBox(height: 14),
              AvailabilityBlock(a, now: _now),
              const SizedBox(height: 6),
              Text(s.noGuarantee, style: const TextStyle(color: JodColors.muted, fontSize: 12)),
            ],
          ),
        ),
        if (d.rates.isNotEmpty) section(s.rates),
        for (final r in d.rates) kv(r.label, r.displayAmount, r.conditions),
        section(s.hours),
        kv(
          opState,
          all24 ? s.open24h : (d.hours.isEmpty ? s.hoursUnknown : ''),
          all24
              ? null
              : [for (final h in d.hours) '${s.weekday(h.weekday)} ${h.is24h ? '24h' : '${h.opens}–${h.closes}'}'].join('  '),
        ),
        if (d.zones.isNotEmpty) section(s.byZone),
        for (final z in d.zones)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
            child: Row(
              children: [
                Expanded(child: Text(z.name, style: const TextStyle(fontSize: 16))),
                AvailabilityBadge(z.availability.at(_now)),
              ],
            ),
          ),
        if (d.entrances.isNotEmpty) section(s.entrances),
        for (final e in d.entrances)
          kv(
            e.name,
            e.clearanceCm == null
                ? ''
                : s.t(
                    'สูงไม่เกิน ${(e.clearanceCm! / 100).toStringAsFixed(1)} ม.',
                    'Max height ${(e.clearanceCm! / 100).toStringAsFixed(1)} m',
                  ),
            e.notes,
          ),
        const SizedBox(height: 24),
      ],
    );
  }
}
