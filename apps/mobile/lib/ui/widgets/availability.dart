import 'package:material_ui/material_ui.dart';

import '../../api/models.dart';
import '../../strings.dart';
import '../../theme.dart';

/// Compact "42/320" pill. Unknown shows "?" with an accessible label — never a guessed number.
class AvailabilityBadge extends StatelessWidget {
  const AvailabilityBadge(this.a, {super.key, this.dense = false});
  final Availability a;
  final bool dense;

  @override
  Widget build(BuildContext context) {
    final c = StatusColors.of(a.state);
    final text = switch (a.state) {
      AvailabilityState.unknown => '?',
      _ when a.capacity != null => '${a.count}/${a.capacity}',
      _ => '${a.count}',
    };
    return Semantics(
      label: S.of(context).availabilityHeadline(a),
      excludeSemantics: true,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: dense ? 7 : 10, vertical: dense ? 2 : 4),
        decoration: BoxDecoration(color: c.main, borderRadius: BorderRadius.circular(99)),
        child: Text(
          text,
          style: TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: dense ? 11 : 13, height: 1.2),
        ),
      ),
    );
  }
}

/// Tinted block used on detail and the selected-site sheet.
class AvailabilityBlock extends StatelessWidget {
  const AvailabilityBlock(this.a, {super.key, required this.now});
  final Availability a;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final s = S.of(context);
    final c = StatusColors.of(a.state);
    final sub = [s.updatedAgo(a.observedAt, now), s.sourceLabel(a)].where((x) => x.isNotEmpty).join(' · ');
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: c.tint, borderRadius: BorderRadius.circular(18)),
      child: Row(
        children: [
          AvailabilityBadge(a),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  s.availabilityHeadline(a),
                  style: TextStyle(color: c.text, fontWeight: FontWeight.w800, fontSize: 16),
                ),
                if (sub.isNotEmpty) Text(sub, style: TextStyle(color: c.text, fontSize: 12)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Map marker: round bubble with a count badge. Selected marker is larger, forest with lime.
class SiteMarker extends StatelessWidget {
  const SiteMarker({super.key, required this.a, required this.selected});
  final Availability a;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    final size = selected ? 52.0 : 40.0;
    return Stack(
      clipBehavior: Clip.none,
      alignment: Alignment.center,
      children: [
        Container(
          width: size,
          height: size,
          decoration: BoxDecoration(
            color: selected ? JodColors.forest : Colors.white,
            shape: BoxShape.circle,
            border: Border.all(color: selected ? JodColors.lime : StatusColors.of(a.state).main, width: selected ? 3 : 2.5),
            boxShadow: const [BoxShadow(color: Color(0x33000000), blurRadius: 6, offset: Offset(0, 2))],
          ),
          child: Icon(Icons.local_parking_rounded, color: selected ? JodColors.lime : JodColors.forest, size: selected ? 28 : 22),
        ),
        Positioned(top: -12, child: AvailabilityBadge(a, dense: true)),
      ],
    );
  }
}
