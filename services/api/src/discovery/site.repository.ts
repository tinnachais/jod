import { Injectable } from '@nestjs/common';
import { LatestReading } from '../domain/availability';
import { Closure, WeeklyInterval } from '../domain/hours';
import { Db } from '../db/db.service';
import { RatePlanRow } from './rates';

/** Public read model: only `published` sites ever leave this repository. */

export interface SiteRow {
  id: string;
  slug: string;
  name_th: string;
  name_en: string | null;
  address_th: string | null;
  address_en: string | null;
  lat: number;
  lng: number;
  timezone: string;
  site_type: string;
  aggregate_mode: 'site' | 'zones';
  amenities: Record<string, string>;
  vehicle_rules: Record<string, string>;
  public_version: number;
  updated_at: Date;
  distance_m: number | null;
  relevance: number;
}

export interface ZoneReading {
  zoneId: string;
  nameTh: string;
  nameEn: string | null;
  reading: LatestReading | null;
}

export interface SiteBundle {
  hours: Map<string, WeeklyInterval[]>;
  closures: Map<string, Closure[]>;
  rates: Map<string, RatePlanRow[]>;
  /** Site-scope authoritative reading (aggregate_mode = 'site'). */
  siteReading: Map<string, LatestReading>;
  /** Every countable zone with its authoritative reading (aggregate_mode = 'zones' and detail view). */
  zones: Map<string, ZoneReading[]>;
}

export interface CandidateQuery {
  q?: string;
  near?: { lat: number; lng: number; radiusMeters: number };
  bbox?: { minLng: number; minLat: number; maxLng: number; maxLat: number };
  vehicleType?: string;
  evOnly?: boolean;
  accessibleOnly?: boolean;
  cap: number;
}

const SITE_COLS = `s.id, s.slug, s.name_th, s.name_en, s.address_th, s.address_en,
  ST_Y(s.point::geometry) AS lat, ST_X(s.point::geometry) AS lng, s.timezone, s.site_type, s.aggregate_mode,
  s.amenities, s.vehicle_rules, s.public_version, s.updated_at`;

function escapeLike(s: string) {
  return s.replace(/[\\%_]/g, (m) => `\\${m}`);
}

@Injectable()
export class SiteRepository {
  constructor(private readonly db: Db) {}

  async candidates(f: CandidateQuery): Promise<SiteRow[]> {
    const params: unknown[] = [];
    const p = (v: unknown) => {
      params.push(v);
      return `$${params.length}`;
    };
    const where = [`s.lifecycle = 'published'`];
    let distance = 'NULL::float8';
    let relevance = '0';
    if (f.near) {
      const pt = `ST_SetSRID(ST_MakePoint(${p(f.near.lng)}, ${p(f.near.lat)}), 4326)::geography`;
      distance = `ST_Distance(s.point, ${pt})`;
      where.push(`ST_DWithin(s.point, ${pt}, ${p(f.near.radiusMeters)})`);
    }
    if (f.bbox) {
      where.push(
        `s.point::geometry && ST_MakeEnvelope(${p(f.bbox.minLng)}, ${p(f.bbox.minLat)}, ${p(f.bbox.maxLng)}, ${p(f.bbox.maxLat)}, 4326)`,
      );
    }
    if (f.q) {
      const like = p(`%${escapeLike(f.q)}%`);
      const prefix = p(`${escapeLike(f.q)}%`);
      where.push(`(s.name_th ILIKE ${like} OR s.name_en ILIKE ${like} OR s.address_th ILIKE ${like}
        OR s.address_en ILIKE ${like} OR EXISTS (SELECT 1 FROM unnest(s.aliases) a WHERE a ILIKE ${like}))`);
      relevance = `(CASE WHEN s.name_th ILIKE ${prefix} OR s.name_en ILIKE ${prefix} THEN 3
        WHEN s.name_th ILIKE ${like} OR s.name_en ILIKE ${like} THEN 2
        WHEN EXISTS (SELECT 1 FROM unnest(s.aliases) a WHERE a ILIKE ${like}) THEN 2 ELSE 1 END)`;
    }
    if (f.vehicleType) where.push(`s.vehicle_rules ->> ${p(f.vehicleType)} = 'yes'`);
    if (f.evOnly) where.push(`s.amenities ->> 'ev' = 'yes'`);
    if (f.accessibleOnly) where.push(`s.amenities ->> 'accessible' = 'yes'`);
    const sql = `SELECT ${SITE_COLS}, ${distance} AS distance_m, ${relevance} AS relevance
      FROM sites s WHERE ${where.join(' AND ')} ORDER BY s.id LIMIT ${p(f.cap)}`;
    return this.db.query<SiteRow>(sql, params);
  }

  async publishedById(id: string): Promise<SiteRow | undefined> {
    const rows = await this.db.query<SiteRow>(
      `SELECT ${SITE_COLS}, NULL::float8 AS distance_m, 0 AS relevance FROM sites s
       WHERE s.id = $1 AND s.lifecycle = 'published'`,
      [id],
    );
    return rows[0];
  }

  async entrances(siteId: string) {
    return this.db.query<{
      id: string; name_th: string; name_en: string | null; lat: number; lng: number;
      direction: 'entry' | 'exit' | 'both' | null; clearance_cm: number | null; notes: string | null;
    }>(
      `SELECT id, name_th, name_en, ST_Y(point::geometry) AS lat, ST_X(point::geometry) AS lng, direction, clearance_cm, notes
       FROM entrances WHERE site_id = $1 AND active ORDER BY name_th`,
      [siteId],
    );
  }

  async bundle(siteIds: string[], now: Date): Promise<SiteBundle> {
    const b: SiteBundle = { hours: new Map(), closures: new Map(), rates: new Map(), siteReading: new Map(), zones: new Map() };
    if (siteIds.length === 0) return b;
    const push = <T>(m: Map<string, T[]>, k: string, v: T) => {
      const arr = m.get(k);
      if (arr) arr.push(v);
      else m.set(k, [v]);
    };

    const [hours, closures, rates, siteLatest, zoneLatest] = await Promise.all([
      this.db.query<{ site_id: string; weekday: number; opens_at: string; closes_at: string; overnight: boolean; is_24h: boolean }>(
        `SELECT site_id, weekday, opens_at::text, closes_at::text, overnight, is_24h FROM operation_hours
         WHERE site_id = ANY($1) ORDER BY weekday, opens_at`,
        [siteIds],
      ),
      this.db.query<{ site_id: string; start_at: Date; end_at: Date }>(
        `SELECT site_id, start_at, end_at FROM closures WHERE site_id = ANY($1) AND end_at > $2`,
        [siteIds, now],
      ),
      this.db.query<RatePlanRow & { site_id: string }>(
        `SELECT id, site_id, vehicle_type, label_th, label_en, currency, base_amount_satang, rate_unit, supports_estimate,
                effective_from, rules
         FROM rate_plans WHERE site_id = ANY($1) AND effective_from <= $2 AND (effective_to IS NULL OR effective_to > $2)
         ORDER BY vehicle_type, effective_from DESC`,
        [siteIds, now],
      ),
      this.db.query<LatestRow & { site_id: string }>(
        `SELECT m.site_id, ${LATEST_COLS}
         FROM source_mappings m
         JOIN integrations i ON i.id = m.integration_id AND i.enabled
         JOIN availability_latest l ON l.mapping_id = m.id
         WHERE m.site_id = ANY($1) AND m.zone_id IS NULL AND m.authoritative AND m.enabled AND m.vehicle_type = 'all'`,
        [siteIds],
      ),
      this.db.query<Partial<LatestRow> & { site_id: string; zone_id: string; name_th: string; name_en: string | null }>(
        `SELECT z.site_id, z.id AS zone_id, z.name_th, z.name_en, ${LATEST_COLS}
         FROM zones z
         LEFT JOIN source_mappings m ON m.zone_id = z.id AND m.site_id = z.site_id AND m.authoritative AND m.enabled
              AND m.vehicle_type = 'all'
              AND EXISTS (SELECT 1 FROM integrations i WHERE i.id = m.integration_id AND i.enabled)
         LEFT JOIN integrations i ON i.id = m.integration_id
         LEFT JOIN availability_latest l ON l.mapping_id = m.id
         WHERE z.site_id = ANY($1) AND z.countable AND z.active
         ORDER BY z.name_th`,
        [siteIds],
      ),
    ]);

    for (const h of hours) {
      push(b.hours, h.site_id, { weekday: h.weekday, opensAt: h.opens_at, closesAt: h.closes_at, overnight: h.overnight, is24h: h.is_24h });
    }
    for (const c of closures) push(b.closures, c.site_id, { startAt: c.start_at, endAt: c.end_at });
    for (const r of rates) {
      // Keep only the newest effective plan per vehicle type.
      const list = b.rates.get(r.site_id);
      if (list?.some((x) => x.vehicle_type === r.vehicle_type)) continue;
      push(b.rates, r.site_id, r);
    }
    for (const l of siteLatest) b.siteReading.set(l.site_id, toReading(l));
    for (const z of zoneLatest) {
      push(b.zones, z.site_id, {
        zoneId: z.zone_id,
        nameTh: z.name_th,
        nameEn: z.name_en,
        reading: z.observed_at ? toReading(z as LatestRow) : null,
      });
    }
    return b;
  }
}

const LATEST_COLS = `i.kind AS integration_kind, l.observed_at, l.fresh_until, l.capacity, l.occupied, l.available`;

interface LatestRow {
  integration_kind: string;
  observed_at: Date;
  fresh_until: Date;
  capacity: number | null;
  occupied: number | null;
  available: number | null;
}

function toReading(l: LatestRow): LatestReading {
  return {
    source: l.integration_kind === 'manual' ? 'OPERATOR_REPORTED' : 'LIVE',
    observedAt: l.observed_at,
    freshUntil: l.fresh_until,
    capacity: l.capacity,
    occupied: l.occupied,
    available: l.available,
  };
}
