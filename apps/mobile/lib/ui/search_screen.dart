import 'dart:async';

import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../state/app_state.dart';
import '../strings.dart';
import '../theme.dart';
import 'detail_screen.dart';
import 'widgets/site_tile.dart';

/// Text search (Thai/English/alias). Works without location; nearby list shows when a centre is known.
class SearchScreen extends StatefulWidget {
  const SearchScreen({super.key, this.near});
  final LatLng? near;

  @override
  State<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends State<SearchScreen> {
  final _ctrl = TextEditingController();
  Timer? _debounce;
  List<SiteSummary> _items = const [];
  bool _loading = false;
  bool _error = false;
  int _seq = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _run(''));
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _ctrl.dispose();
    super.dispose();
  }

  void _changed(String q) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () => _run(q));
  }

  Future<void> _run(String q) async {
    final app = AppScope.read(context);
    final query = q.trim();
    if (query.isEmpty && widget.near == null) {
      setState(() => _items = const []);
      return;
    }
    final seq = ++_seq;
    setState(() => _loading = true);
    try {
      final items = await app.api.search(
        q: query.isEmpty ? null : query,
        lat: widget.near?.latitude,
        lng: widget.near?.longitude,
        locale: app.locale,
      );
      if (mounted && seq == _seq) {
        setState(() {
          _items = items;
          _error = false;
        });
      }
    } catch (_) {
      if (mounted && seq == _seq) setState(() => _error = true);
    } finally {
      if (mounted && seq == _seq) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final now = DateTime.now();
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 8, 6),
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _ctrl,
                      autofocus: true,
                      onChanged: _changed,
                      textInputAction: TextInputAction.search,
                      onSubmitted: _run,
                      decoration: InputDecoration(
                        hintText: s.searchHint,
                        prefixIcon: const Icon(Icons.search),
                        filled: true,
                        fillColor: Colors.white,
                        contentPadding: const EdgeInsets.symmetric(vertical: 14),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(99),
                          borderSide: const BorderSide(color: JodColors.forest),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(99),
                          borderSide: const BorderSide(color: JodColors.forest, width: 1.5),
                        ),
                      ),
                    ),
                  ),
                  TextButton(onPressed: () => Navigator.of(context).pop(), child: Text(s.cancel)),
                ],
              ),
            ),
            if (_loading) const LinearProgressIndicator(minHeight: 2),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 4),
              child: Align(
                alignment: Alignment.centerLeft,
                child: Text(
                  _ctrl.text.trim().isEmpty ? s.t('ที่จอดใกล้ ๆ', 'Nearby') : s.t('ผลการค้นหา', 'Results'),
                  style: const TextStyle(color: JodColors.muted, fontWeight: FontWeight.w700),
                ),
              ),
            ),
            Expanded(
              child: _error
                  ? Center(
                      child: TextButton(onPressed: () => _run(_ctrl.text), child: Text('${s.loadFailed} · ${s.retry}')),
                    )
                  : _items.isEmpty && !_loading
                  ? Center(
                      child: Text(s.noResults, style: const TextStyle(color: JodColors.muted)),
                    )
                  : ListView.separated(
                      itemCount: _items.length,
                      separatorBuilder: (_, _) => const Divider(indent: 20, endIndent: 20),
                      itemBuilder: (_, i) => SiteTile(
                        site: _items[i],
                        now: now,
                        onTap: () =>
                            Navigator.of(context)
                                .push(MaterialPageRoute<void>(builder: (_) => DetailScreen(siteId: _items[i].id))),
                      ),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
