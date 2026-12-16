/// Wire models for the JOD public API (packages/contracts/openapi.yaml).
library;

enum AvailabilityState { available, limited, full, unknown }

enum AvailabilitySource { live, operatorReported, none }

AvailabilityState _state(String? s) => switch (s) {
  'AVAILABLE' => AvailabilityState.available,
  'LIMITED' => AvailabilityState.limited,
  'FULL' => AvailabilityState.full,
  _ => AvailabilityState.unknown,
};

AvailabilitySource _source(String? s) => switch (s) {
  'LIVE' => AvailabilitySource.live,
  'OPERATOR_REPORTED' => AvailabilitySource.operatorReported,
  _ => AvailabilitySource.none,
};

DateTime? _date(Object? v) => v is String ? DateTime.tryParse(v) : null;
int? _int(Object? v) => v is num ? v.toInt() : null;

class Availability {
  const Availability({
    required this.state,
    required this.count,
    required this.capacity,
    required this.source,
    this.observedAt,
    this.freshUntil,
    this.reason,
  });

  final AvailabilityState state;
  final int? count;
  final int? capacity;
  final AvailabilitySource source;
  final DateTime? observedAt;
  final DateTime? freshUntil;
  final String? reason;

  factory Availability.fromJson(Map<String, dynamic> j) => Availability(
    state: _state(j['state'] as String?),
    count: _int(j['count']),
    capacity: _int(j['capacity']),
    source: _source(j['source'] as String?),
    observedAt: _date(j['observedAt']),
    freshUntil: _date(j['freshUntil']),
    reason: j['reason'] as String?,
  );

  static const none = Availability(
    state: AvailabilityState.unknown,
    count: null,
    capacity: null,
    source: AvailabilitySource.none,
  );

  /// LIVE-04: the client expires a reading at freshUntil even with no server push.
  Availability at(DateTime now) {
    final fu = freshUntil;
    if (state == AvailabilityState.unknown || fu == null || now.isBefore(fu)) return this;
    return Availability(
      state: AvailabilityState.unknown,
      count: null,
      capacity: capacity,
      source: source,
      observedAt: observedAt,
      freshUntil: freshUntil,
      reason: 'STALE',
    );
  }
}

class GeoPoint {
  const GeoPoint(this.lat, this.lng);
  final double lat;
  final double lng;
  factory GeoPoint.fromJson(Map<String, dynamic> j) => GeoPoint((j['lat'] as num).toDouble(), (j['lng'] as num).toDouble());
}

enum OperatingState { open, closed, unknown }

OperatingState _op(String? s) => switch (s) {
  'OPEN' => OperatingState.open,
  'CLOSED' => OperatingState.closed,
  _ => OperatingState.unknown,
};

class SiteSummary {
  const SiteSummary({
    required this.id,
    required this.slug,
    required this.name,
    required this.point,
    required this.operatingState,
    required this.availability,
    this.address,
    this.distanceMeters,
    this.rateLabel,
    this.baseRateSatang,
    this.amenities = const {},
  });

  final String id;
  final String slug;
  final String name;
  final GeoPoint point;
  final String? address;
  final int? distanceMeters;
  final OperatingState operatingState;
  final Availability availability;
  final String? rateLabel;
  final int? baseRateSatang;
  final Map<String, String> amenities;

  factory SiteSummary.fromJson(Map<String, dynamic> j) => SiteSummary(
    id: j['id'] as String,
    slug: j['slug'] as String,
    name: j['name'] as String,
    point: GeoPoint.fromJson(j['point'] as Map<String, dynamic>),
    address: j['address'] as String?,
    distanceMeters: _int(j['distanceMeters']),
    operatingState: _op(j['operatingState'] as String?),
    availability: Availability.fromJson(j['availability'] as Map<String, dynamic>),
    rateLabel: j['rateLabel'] as String?,
    baseRateSatang: _int(j['baseRateSatang']),
    amenities: (j['amenities'] as Map<String, dynamic>? ?? {}).map((k, v) => MapEntry(k, v.toString())),
  );
}

class Entrance {
  const Entrance({
    required this.id,
    required this.name,
    required this.point,
    required this.direction,
    this.clearanceCm,
    this.notes,
  });
  final String id;
  final String name;
  final GeoPoint point;
  final String direction;
  final int? clearanceCm;
  final String? notes;

  factory Entrance.fromJson(Map<String, dynamic> j) => Entrance(
    id: j['id'] as String,
    name: j['name'] as String,
    point: GeoPoint.fromJson(j['point'] as Map<String, dynamic>),
    direction: j['direction'] as String? ?? 'both',
    clearanceCm: _int(j['clearanceCm']),
    notes: j['notes'] as String?,
  );
}

class Rate {
  const Rate({required this.label, required this.displayAmount, this.conditions, this.vehicleType});
  final String label;
  final String displayAmount;
  final String? conditions;
  final String? vehicleType;

  factory Rate.fromJson(Map<String, dynamic> j) => Rate(
    label: j['label'] as String,
    displayAmount: (j['displayAmount'] ?? j['label']) as String,
    conditions: j['conditions'] as String?,
    vehicleType: j['vehicleType'] as String?,
  );
}

class ZoneAvailability {
  const ZoneAvailability(this.id, this.name, this.availability);
  final String id;
  final String name;
  final Availability availability;
}

class Hours {
  const Hours(this.weekday, this.opens, this.closes, this.is24h);
  final int weekday;
  final String opens;
  final String closes;
  final bool is24h;
}

class SiteDetail {
  const SiteDetail({
    required this.summary,
    required this.entrances,
    required this.rates,
    required this.zones,
    required this.hours,
  });

  final SiteSummary summary;
  final List<Entrance> entrances;
  final List<Rate> rates;
  final List<ZoneAvailability> zones;
  final List<Hours> hours;

  factory SiteDetail.fromJson(Map<String, dynamic> j) => SiteDetail(
    summary: SiteSummary.fromJson(j),
    entrances: [for (final e in j['entrances'] as List? ?? const []) Entrance.fromJson(e as Map<String, dynamic>)],
    rates: [for (final r in j['rates'] as List? ?? const []) Rate.fromJson(r as Map<String, dynamic>)],
    zones: [
      for (final z in j['zoneAvailability'] as List? ?? const [])
        ZoneAvailability(
          (z as Map<String, dynamic>)['id'] as String,
          z['name'] as String,
          Availability.fromJson(z['availability'] as Map<String, dynamic>),
        ),
    ],
    hours: [
      for (final h in j['hours'] as List? ?? const [])
        Hours(
          (h as Map<String, dynamic>)['weekday'] as int,
          h['opens'] as String? ?? '',
          h['closes'] as String? ?? '',
          h['is24h'] as bool? ?? false,
        ),
    ],
  );
}

class MapCluster {
  const MapCluster(this.id, this.point, this.count);
  final String id;
  final GeoPoint point;
  final int count;
}

class MapResult {
  const MapResult(this.sites, this.clusters);
  final List<SiteSummary> sites;
  final List<MapCluster> clusters;

  factory MapResult.fromJson(Map<String, dynamic> j) => MapResult(
    [for (final s in j['sites'] as List) SiteSummary.fromJson(s as Map<String, dynamic>)],
    [
      for (final c in j['clusters'] as List)
        MapCluster(
          (c as Map<String, dynamic>)['id'] as String,
          GeoPoint.fromJson(c['point'] as Map<String, dynamic>),
          c['count'] as int,
        ),
    ],
  );
}
