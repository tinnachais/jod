import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../state/app_state.dart';
import '../strings.dart';
import '../theme.dart';
import 'detail_screen.dart';
import 'widgets/site_tile.dart';

class SavedScreen extends StatefulWidget {
  const SavedScreen({super.key});
  @override
  State<SavedScreen> createState() => _SavedScreenState();
}

class _SavedScreenState extends State<SavedScreen> {
  Future<List<SiteSummary>>? _future;
  Set<String> _loadedFor = const {};

  Future<List<SiteSummary>> _load(AppState app) async {
    final out = <SiteSummary>[];
    for (final id in app.favorites) {
      try {
        out.add((await app.api.detail(id, locale: app.locale)).summary);
      } catch (_) {
        // Unpublished/merged sites simply drop out of the list.
      }
    }
    return out;
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final app = AppScope.of(context);
    if (_future == null || _loadedFor.length != app.favorites.length || !_loadedFor.containsAll(app.favorites)) {
      _loadedFor = app.favorites;
      _future = _load(app);
    }
    return Scaffold(
      appBar: AppBar(
        title: Text(s.saved, style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800)),
        centerTitle: false,
      ),
      body: Column(
        children: [
          Container(
            margin: const EdgeInsets.fromLTRB(20, 4, 20, 8),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(color: const Color(0xFFEFF6DA), borderRadius: BorderRadius.circular(16)),
            child: Row(
              children: [
                const Icon(Icons.bookmark_border, color: JodColors.forest),
                const SizedBox(width: 10),
                Expanded(child: Text(s.savedOnDevice, style: const TextStyle(fontSize: 13))),
              ],
            ),
          ),
          Expanded(
            child: FutureBuilder<List<SiteSummary>>(
              future: _future,
              builder: (context, snap) {
                if (app.favorites.isEmpty) {
                  return Center(
                    child: Text(s.nothingSaved, style: const TextStyle(color: JodColors.muted)),
                  );
                }
                if (!snap.hasData) return const Center(child: CircularProgressIndicator());
                final items = snap.data!;
                final now = DateTime.now();
                return RefreshIndicator(
                  onRefresh: () async => setState(() => _future = _load(app)),
                  child: ListView.separated(
                    itemCount: items.length,
                    separatorBuilder: (_, _) => const Divider(indent: 20, endIndent: 20),
                    itemBuilder: (_, i) => SiteTile(
                      site: items[i],
                      now: now,
                      onTap: () =>
                          Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => DetailScreen(siteId: items[i].id))),
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
