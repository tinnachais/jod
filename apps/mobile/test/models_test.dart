import 'package:flutter_test/flutter_test.dart';
import 'package:jod/api/models.dart';

void main() {
  final sample = {
    'id': '0c1304b3-28e3-4fd0-98da-8b7cdcfb4856',
    'slug': 'demo-site-a',
    'name': 'อาคารจอดรถ ตัวอย่าง A',
    'point': {'lat': 13.74, 'lng': 100.53},
    'distanceMeters': 420,
    'operatingState': 'OPEN',
    'rateLabel': '20 บาท/ชม.',
    'baseRateSatang': 2000,
    'availability': {
      'state': 'AVAILABLE',
      'count': 42,
      'capacity': 320,
      'source': 'LIVE',
      'coverage': 'COMPLETE',
      'observedAt': '2026-12-16T10:00:00Z',
      'freshUntil': '2026-12-16T10:02:00Z',
    },
  };

  test('parses the documented SiteSummary', () {
    final s = SiteSummary.fromJson(sample);
    expect(s.availability.state, AvailabilityState.available);
    expect(s.availability.count, 42);
    expect(s.operatingState, OperatingState.open);
    expect(s.point.lng, 100.53);
  });

  test('LIVE-04: client expires a reading at freshUntil without a server push', () {
    final a = SiteSummary.fromJson(sample).availability;
    expect(a.at(DateTime.utc(2026, 12, 16, 10, 1, 59)).count, 42);
    final stale = a.at(DateTime.utc(2026, 12, 16, 10, 2, 0));
    expect(stale.state, AvailabilityState.unknown);
    expect(stale.count, isNull);
    expect(stale.reason, 'STALE');
    expect(stale.observedAt, a.observedAt);
  });

  test('unknown availability keeps null, never 0', () {
    final a = Availability.fromJson({'state': 'UNKNOWN', 'count': null, 'capacity': null, 'source': 'NONE', 'coverage': 'NONE'});
    expect(a.count, isNull);
    expect(a.source, AvailabilitySource.none);
  });
}
