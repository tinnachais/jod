import 'dart:convert';

import 'package:http/http.dart' as http;

import '../config.dart';
import 'models.dart';

class ApiException implements Exception {
  ApiException(this.status, this.code, this.message);
  final int status;
  final String code;
  final String message;
  @override
  String toString() => 'ApiException($status, $code)';
}

class SiteFilters {
  const SiteFilters({this.availableOnly = false, this.openOnly = false, this.evOnly = false, this.accessibleOnly = false});
  final bool availableOnly;
  final bool openOnly;
  final bool evOnly;
  final bool accessibleOnly;

  SiteFilters copyWith({bool? availableOnly, bool? openOnly, bool? evOnly, bool? accessibleOnly}) => SiteFilters(
    availableOnly: availableOnly ?? this.availableOnly,
    openOnly: openOnly ?? this.openOnly,
    evOnly: evOnly ?? this.evOnly,
    accessibleOnly: accessibleOnly ?? this.accessibleOnly,
  );

  Map<String, String> toQuery() => {
    if (availableOnly) 'availableOnly': 'true',
    if (openOnly) 'openOnly': 'true',
    if (evOnly) 'evOnly': 'true',
    if (accessibleOnly) 'accessibleOnly': 'true',
  };
}

/// Thin client over the public discovery API. Guest use: no auth header.
class JodApi {
  JodApi({http.Client? client, String? base}) : _client = client ?? http.Client(), _base = base ?? AppConfig.apiBase;

  final http.Client _client;
  final String _base;

  Future<Map<String, dynamic>> _get(String path, Map<String, String> query) async {
    final uri = Uri.parse('$_base$path').replace(queryParameters: query.isEmpty ? null : query);
    final res = await _client.get(uri, headers: {'accept': 'application/json'}).timeout(const Duration(seconds: 12));
    final body = res.body.isEmpty ? <String, dynamic>{} : jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
    if (res.statusCode >= 400) {
      throw ApiException(res.statusCode, body['code'] as String? ?? 'ERROR', body['message'] as String? ?? '');
    }
    return body;
  }

  Future<MapResult> map({
    required double minLng,
    required double minLat,
    required double maxLng,
    required double maxLat,
    required int zoom,
    String locale = 'th',
    SiteFilters filters = const SiteFilters(),
  }) async {
    String f(double v) => v.toStringAsFixed(5);
    return MapResult.fromJson(
      await _get('/map', {
        'bbox': '${f(minLng)},${f(minLat)},${f(maxLng)},${f(maxLat)}',
        'zoom': '$zoom',
        'locale': locale,
        ...filters.toQuery(),
      }),
    );
  }

  Future<List<SiteSummary>> search({
    String? q,
    double? lat,
    double? lng,
    String locale = 'th',
    String? sort,
    SiteFilters filters = const SiteFilters(),
  }) async {
    final j = await _get('/sites', {
      if (q != null && q.isNotEmpty) 'q': q,
      if (lat != null) 'lat': '$lat',
      if (lng != null) 'lng': '$lng',
      'sort': ?sort,
      'locale': locale,
      'limit': '50',
      ...filters.toQuery(),
    });
    return [for (final s in j['items'] as List) SiteSummary.fromJson(s as Map<String, dynamic>)];
  }

  Future<SiteDetail> detail(String id, {String locale = 'th'}) async =>
      SiteDetail.fromJson(await _get('/sites/$id', {'locale': locale}));

  Future<Availability> availability(String id) async => Availability.fromJson(await _get('/sites/$id/availability', {}));
}
