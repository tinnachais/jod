import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:jod/api/jod_api.dart';
import 'package:jod/api/models.dart';
import 'package:jod/main.dart';
import 'package:jod/state/app_state.dart';
import 'package:jod/ui/detail_screen.dart';
import 'package:jod/ui/widgets/availability.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

Map<String, dynamic> detailJson(DateTime now) => {
  'id': 'site-1',
  'slug': 'demo',
  'name': 'ลานจอด ตัวอย่าง B',
  'point': {'lat': 13.74, 'lng': 100.53},
  'operatingState': 'OPEN',
  'rateLabel': '30 บาท/ชม.',
  'availability': {
    'state': 'LIMITED',
    'count': 3,
    'capacity': 40,
    'source': 'LIVE',
    'coverage': 'COMPLETE',
    'observedAt': now.toUtc().toIso8601String(),
    'freshUntil': now.add(const Duration(minutes: 2)).toUtc().toIso8601String(),
  },
  'entrances': [
    {
      'id': 'e1',
      'name': 'ทางเข้าหลัก',
      'point': {'lat': 13.7446, 'lng': 100.5293},
      'direction': 'both',
      'clearanceCm': 210,
    },
  ],
  'rates': [
    {'id': 'r1', 'label': 'รถยนต์ รายชั่วโมง', 'displayAmount': '30 บาท/ชม.', 'currency': 'THB', 'supportsEstimate': false},
  ],
  'zoneAvailability': [],
  'hours': [
    for (var d = 0; d < 7; d++) {'weekday': d, 'opens': '06:00', 'closes': '22:00', 'overnight': false, 'is24h': false},
  ],
};

Future<AppState> state(http.Client client) async {
  SharedPreferences.setMockInitialValues({});
  return AppState(
    api: JodApi(client: client, base: 'http://test/v1'),
    prefs: await SharedPreferences.getInstance(),
  );
}

void main() {
  testWidgets('unknown badge shows ? with a spoken label (not colour-only)', (t) async {
    final st = await state(MockClient((_) async => http.Response('{}', 404)));
    await t.pumpWidget(
      JodApp(
        state: st,
        home: const Scaffold(body: AvailabilityBadge(Availability.none)),
      ),
    );
    expect(find.text('?'), findsOneWidget);
    expect(find.bySemanticsLabel('ไม่ทราบข้อมูลที่ว่าง'), findsOneWidget);
  });

  testWidgets('detail shows count, source, no-guarantee note and rates', (t) async {
    final client = MockClient((req) async {
      expect(req.url.path, '/v1/sites/site-1');
      return http.Response.bytes(
        utf8.encode(jsonEncode(detailJson(DateTime.now()))),
        200,
        headers: {'content-type': 'application/json'},
      );
    });
    final st = await state(client);
    await t.pumpWidget(
      JodApp(
        state: st,
        home: const DetailScreen(siteId: 'site-1'),
      ),
    );
    await t.pump();
    await t.pump();
    expect(find.text('ลานจอด ตัวอย่าง B'), findsOneWidget);
    expect(find.text('ว่าง 3 คัน'), findsOneWidget);
    expect(find.text('ไม่รับประกันว่าจะมีที่ว่างเมื่อไปถึง'), findsOneWidget);
    expect(find.text('30 บาท/ชม.'), findsOneWidget);
    expect(find.text('เลือกทางเข้าและนำทาง'), findsOneWidget);
  });

  testWidgets('English locale switches copy', (t) async {
    final st = await state(MockClient((_) async => http.Response('{}', 404)));
    await st.setLocale('en');
    await t.pumpWidget(
      JodApp(
        state: st,
        home: const Scaffold(body: AvailabilityBadge(Availability.none)),
      ),
    );
    expect(find.bySemanticsLabel('Availability unknown'), findsOneWidget);
  });

  test('guest favourites persist on device', () async {
    final st = await state(MockClient((_) async => http.Response('{}', 404)));
    await st.toggleFavorite('a');
    expect(st.isFavorite('a'), isTrue);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getStringList('guest_favorites'), ['a']);
  });
}
