import { Injectable } from '@nestjs/common';
import { ApiError } from '../common/api-error';
import { Clock } from '../common/clock';
import { aggregateZones, Availability, AvailabilityState, fromReading, noSource } from '../domain/availability';
import { BBox, BBoxError, clusterGridSize, parseBBox } from '../domain/geo';
import { operatingState, OperatingState } from '../domain/hours';
import { baseHourlySatang, Locale, primaryPlan, rateLabel, satang } from './rates';
import { SiteBundle, SiteRepository, SiteRow } from './site.repository';

export interface Filters {
  q?: string;
  vehicleType?: string;
  availableOnly?: boolean;
  openOnly?: boolean;
  evOnly?: boolean;
  accessibleOnly?: boolean;
  maxHourlySatang?: number;
  locale: Locale;
}

export interface SearchQuery extends Filters {
  lat?: number;
  lng?: number;
  radiusMeters?: number;
  sort?: 'distance' | 'price' | 'availability' | 'relevance';
  cursor?: string;
  limit: number;
}

export interface SiteSummary {
  id: string;
  slug: string;
  name: string;
  point: { lat: number; lng: number };
  address: string | null;
  distanceMeters: number | null;
  operatingState: OperatingState;
  availability: Availability;
  rateLabel: string | null;
  baseRateSatang: number | null;
  amenities: Record<string, 'YES' | 'NO' | 'UNKNOWN'>;
}

/** Bounded candidate set per request; pilot scale is 20–200 sites (Architecture.md). */
const CANDIDATE_CAP = 500;
const MAP_SITE_CAP = 300;
const DEFAULT_RADIUS_M = 5000;
const DEFAULT_VEHICLE = 'car';
const STATE_RANK: Record<AvailabilityState, number> = { AVAILABLE: 0, LIMITED: 1, FULL: 2, UNKNOWN: 3 };

@Injectable()
export class DiscoveryService {
  constructor(
    private readonly repo: SiteRepository,
    private readonly clock: Clock,
  ) {}

  async search(q: SearchQuery) {
    if ((q.lat == null) !== (q.lng == null)) throw ApiError.badRequest('LOCATION_INCOMPLETE', 'lat and lng must be given together');
    if (!q.q && q.lat == null) throw ApiError.badRequest('QUERY_REQUIRED', 'Provide q or lat/lng');
    const near = q.lat != null && q.lng != null ? { lat: q.lat, lng: q.lng, radiusMeters: q.radiusMeters ?? DEFAULT_RADIUS_M } : undefined;
    const rows = await this.repo.candidates({ ...this.sqlFilters(q), q: q.q?.trim() || undefined, near, cap: CANDIDATE_CAP });
    const now = this.clock.now();
    const bundle = await this.repo.bundle(rows.map((r) => r.id), now);
    const items = rows
      .map((r) => ({ row: r, summary: this.summarize(r, bundle, q, now) }))
      .filter(({ summary }) => this.passesComputed(summary, q));

    const sort = q.sort ?? (q.q ? 'relevance' : near ? 'distance' : undefined);
    items.sort((a, b) => compare(a.row, a.summary, b.row, b.summary, sort));

    const offset = decodeCursor(q.cursor);
    const page = items.slice(offset, offset + q.limit).map((x) => x.summary);
    const nextCursor = offset + q.limit < items.length ? encodeCursor(offset + q.limit) : null;
    return { items: page, nextCursor };
  }

  async map(rawBbox: string | undefined, zoom: number, f: Filters) {
    let bbox: BBox;
    try {
      bbox = parseBBox(rawBbox);
    } catch (e) {
      if (e instanceof BBoxError) throw ApiError.badRequest(e.code, e.message);
      throw e;
    }
    const rows = await this.repo.candidates({ ...this.sqlFilters(f), q: f.q?.trim() || undefined, bbox, cap: CANDIDATE_CAP });
    const now = this.clock.now();
    const bundle = await this.repo.bundle(rows.map((r) => r.id), now);
    const summaries = rows.map((r) => this.summarize(r, bundle, f, now)).filter((s) => this.passesComputed(s, f));

    const grid = clusterGridSize(zoom);
    if (grid == null) {
      return { sites: summaries.slice(0, MAP_SITE_CAP), clusters: [], truncated: summaries.length > MAP_SITE_CAP };
    }
    const cells = new Map<string, SiteSummary[]>();
    for (const s of summaries) {
      const key = `${zoom}:${Math.floor(s.point.lng / grid)}:${Math.floor(s.point.lat / grid)}`;
      const list = cells.get(key);
      if (list) list.push(s);
      else cells.set(key, [s]);
    }
    const sites: SiteSummary[] = [];
    const clusters: Array<{ id: string; point: { lat: number; lng: number }; count: number }> = [];
    for (const [key, list] of cells) {
      if (list.length === 1) sites.push(list[0]!);
      else
        clusters.push({
          id: `c:${key}`,
          count: list.length,
          point: {
            lat: round6(list.reduce((a, s) => a + s.point.lat, 0) / list.length),
            lng: round6(list.reduce((a, s) => a + s.point.lng, 0) / list.length),
          },
        });
    }
    return { sites, clusters };
  }

  async detail(id: string, locale: Locale, vehicleType = DEFAULT_VEHICLE) {
    const row = await this.findPublished(id);
    const now = this.clock.now();
    const bundle = await this.repo.bundle([row.id], now);
    const summary = this.summarize(row, bundle, { locale, vehicleType }, now);
    const entrances = await this.entrances(row.id, locale);
    const plans = bundle.rates.get(row.id) ?? [];
    return {
      ...summary,
      timezone: row.timezone,
      siteType: row.site_type,
      vehicleRules: row.vehicle_rules,
      updatedAt: row.updated_at.toISOString(),
      publicVersion: row.public_version,
      photos: [] as string[],
      entrances,
      rates: plans.map((p) => ({
        id: p.id,
        label: (locale === 'en' && p.label_en) || p.label_th,
        displayAmount: rateLabel(p, locale),
        vehicleType: p.vehicle_type,
        currency: 'THB' as const,
        baseAmountSatang: satang(p.base_amount_satang),
        unit: p.rate_unit,
        effectiveFrom: p.effective_from.toISOString(),
        supportsEstimate: p.supports_estimate,
        conditions: typeof p.rules.conditions_th === 'string' || typeof p.rules.conditions_en === 'string'
          ? String((locale === 'en' && p.rules.conditions_en) || p.rules.conditions_th || '')
          : null,
      })),
      hours: (bundle.hours.get(row.id) ?? []).map((h) => ({
        weekday: h.weekday,
        opens: h.opensAt.slice(0, 5),
        closes: h.closesAt.slice(0, 5),
        overnight: h.overnight,
        is24h: h.is24h,
      })),
      zoneAvailability: (bundle.zones.get(row.id) ?? []).map((z) => ({
        id: z.zoneId,
        name: (locale === 'en' && z.nameEn) || z.nameTh,
        availability: fromReading(z.reading, now),
      })),
    };
  }

  async availability(id: string): Promise<Availability> {
    const row = await this.findPublished(id);
    const now = this.clock.now();
    const bundle = await this.repo.bundle([row.id], now);
    return siteAvailability(row, bundle, now);
  }

  private async findPublished(id: string): Promise<SiteRow> {
    if (!UUID_RE.test(id)) throw ApiError.notFound('Site not found');
    const row = await this.repo.publishedById(id);
    if (!row) throw ApiError.notFound('Site not found');
    return row;
  }

  private async entrances(siteId: string, locale: Locale) {
    const rows = await this.repo.entrances(siteId);
    return rows.map((e) => ({
      id: e.id,
      name: (locale === 'en' && e.name_en) || e.name_th,
      point: { lat: round6(e.lat), lng: round6(e.lng) },
      direction: e.direction ?? 'both',
      clearanceCm: e.clearance_cm,
      notes: e.notes,
    }));
  }

  private sqlFilters(f: Filters) {
    return { vehicleType: f.vehicleType, evOnly: f.evOnly, accessibleOnly: f.accessibleOnly };
  }

  private summarize(r: SiteRow, b: SiteBundle, f: Pick<Filters, 'locale' | 'vehicleType'>, now: Date): SiteSummary {
    const plans = b.rates.get(r.id) ?? [];
    const vehicle = f.vehicleType ?? DEFAULT_VEHICLE;
    const plan = primaryPlan(plans, vehicle);
    return {
      id: r.id,
      slug: r.slug,
      name: (f.locale === 'en' && r.name_en) || r.name_th,
      point: { lat: round6(r.lat), lng: round6(r.lng) },
      address: (f.locale === 'en' && r.address_en) || r.address_th,
      distanceMeters: r.distance_m == null ? null : Math.round(r.distance_m),
      operatingState: operatingState(b.hours.get(r.id) ?? [], b.closures.get(r.id) ?? [], now, r.timezone),
      availability: siteAvailability(r, b, now),
      rateLabel: plan ? rateLabel(plan, f.locale) : null,
      baseRateSatang: baseHourlySatang(plans, vehicle),
      amenities: Object.fromEntries(
        Object.entries(r.amenities).map(([k, v]) => [k, v === 'yes' ? 'YES' : v === 'no' ? 'NO' : 'UNKNOWN']),
      ),
    };
  }

  /** Positive filters exclude unknowns (acceptance DISC-04). */
  private passesComputed(s: SiteSummary, f: Filters): boolean {
    if (f.availableOnly && !(s.availability.state === 'AVAILABLE' || s.availability.state === 'LIMITED')) return false;
    if (f.openOnly && s.operatingState !== 'OPEN') return false;
    if (f.maxHourlySatang != null && (s.baseRateSatang == null || s.baseRateSatang > f.maxHourlySatang)) return false;
    return true;
  }
}

export function siteAvailability(r: Pick<SiteRow, 'id' | 'aggregate_mode'>, b: SiteBundle, now: Date): Availability {
  if (r.aggregate_mode === 'zones') {
    const zones = b.zones.get(r.id) ?? [];
    return zones.length ? aggregateZones(zones.map((z) => z.reading), now) : noSource();
  }
  return fromReading(b.siteReading.get(r.id), now);
}

function compare(ar: SiteRow, a: SiteSummary, br: SiteRow, b: SiteSummary, sort?: string): number {
  let d = 0;
  if (sort === 'distance') d = (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity);
  else if (sort === 'relevance') d = br.relevance - ar.relevance || (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity);
  else if (sort === 'price') d = (a.baseRateSatang ?? Infinity) - (b.baseRateSatang ?? Infinity); // unknown last (DISC-05)
  else if (sort === 'availability') {
    d = STATE_RANK[a.availability.state] - STATE_RANK[b.availability.state] || (b.availability.count ?? -1) - (a.availability.count ?? -1);
  }
  if (Number.isNaN(d)) d = 0;
  // Stable tiebreak: name then id.
  return d || a.name.localeCompare(b.name, 'th') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function round6(n: number) {
  return Math.round(n * 1e6) / 1e6;
}

function encodeCursor(offset: number) {
  return Buffer.from(JSON.stringify({ o: offset })).toString('base64url');
}

function decodeCursor(c?: string): number {
  if (!c) return 0;
  try {
    const o = JSON.parse(Buffer.from(c, 'base64url').toString('utf8')).o;
    if (Number.isSafeInteger(o) && o >= 0 && o <= CANDIDATE_CAP) return o;
  } catch {
    /* fall through */
  }
  throw ApiError.badRequest('INVALID_CURSOR', 'cursor is invalid');
}
