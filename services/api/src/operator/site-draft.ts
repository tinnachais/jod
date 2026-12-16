import { randomUUID } from 'node:crypto';
import { THAILAND } from '../domain/geo';

/**
 * Site draft payload (OpenAPI #/components/schemas/Draft, refined for Phase 1).
 * Stored verbatim in site_versions.payload; applied to the public projection only on approval.
 */

export const SITE_TYPES = ['surface', 'multi_storey', 'mall', 'office', 'hotel', 'hospital', 'transit', 'airport', 'other'] as const;
export const AMENITY_KEYS = ['ev', 'accessible', 'covered', 'security', 'toilet', 'valet', 'motorcycle_area'] as const;
export const VEHICLE_KEYS = ['car', 'motorcycle', 'ev', 'accessible', 'van'] as const;
export const ZONE_KINDS = ['building', 'floor', 'section', 'lot'] as const;
export const RATE_UNITS = ['hour', 'day', 'fixed', 'month', 'other'] as const;
type Tri = 'yes' | 'no' | 'unknown';

export interface DraftPoint {
  lat: number;
  lng: number;
}
export interface DraftEntrance {
  id: string;
  nameTh: string;
  nameEn: string | null;
  point: DraftPoint;
  direction: 'entry' | 'exit' | 'both';
  clearanceCm: number | null;
  notes: string | null;
}
export interface DraftZone {
  id: string;
  nameTh: string;
  nameEn: string | null;
  kind: (typeof ZONE_KINDS)[number];
  countable: boolean;
  nominalCapacity: number | null;
  parentId: string | null;
}
export interface DraftRate {
  vehicleType: (typeof VEHICLE_KEYS)[number];
  labelTh: string;
  labelEn: string | null;
  baseAmountSatang: number | null;
  unit: (typeof RATE_UNITS)[number];
  conditionsTh: string | null;
  conditionsEn: string | null;
}
export interface DraftHours {
  weekday: number;
  opens: string;
  closes: string;
  overnight: boolean;
  is24h: boolean;
}
export interface SiteDraft {
  nameTh: string;
  nameEn: string | null;
  addressTh: string | null;
  addressEn: string | null;
  province: string | null;
  district: string | null;
  point: DraftPoint;
  siteType: (typeof SITE_TYPES)[number];
  timezone: string;
  aggregateMode: 'site' | 'zones';
  aliases: string[];
  amenities: Partial<Record<(typeof AMENITY_KEYS)[number], Tri>>;
  vehicleRules: Partial<Record<(typeof VEHICLE_KEYS)[number], Tri>>;
  contact: { phone?: string; website?: string };
  entrances: DraftEntrance[];
  zones: DraftZone[];
  rates: DraftRate[];
  hours: DraftHours[];
}

export class DraftError extends Error {
  constructor(
    public readonly field: string,
    message: string,
  ) {
    super(message);
  }
}

type O = Record<string, unknown>;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function obj(v: unknown, field: string): O {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new DraftError(field, 'must be an object');
  return v as O;
}
function str(v: unknown, field: string, max: number, required = false): string | null {
  if (v === undefined || v === null || v === '') {
    if (required) throw new DraftError(field, 'is required');
    return null;
  }
  if (typeof v !== 'string') throw new DraftError(field, 'must be text');
  const t = v.trim();
  if (required && !t) throw new DraftError(field, 'is required');
  if (t.length > max) throw new DraftError(field, `must be at most ${max} characters`);
  return t || null;
}
function int(v: unknown, field: string, min: number, max: number): number | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min || v > max) throw new DraftError(field, `must be an integer ${min}–${max}`);
  return v;
}
function oneOf<T extends string>(v: unknown, field: string, allowed: readonly T[], dflt?: T): T {
  if ((v === undefined || v === null) && dflt !== undefined) return dflt;
  if (typeof v !== 'string' || !allowed.includes(v as T)) throw new DraftError(field, `must be one of ${allowed.join(', ')}`);
  return v as T;
}
function arr(v: unknown, field: string, max: number): unknown[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new DraftError(field, 'must be a list');
  if (v.length > max) throw new DraftError(field, `at most ${max} items`);
  return v;
}
function point(v: unknown, field: string): DraftPoint {
  const p = obj(v, field);
  const lat = p.lat;
  const lng = p.lng;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new DraftError(field, 'lat and lng are required');
  }
  if (lng < THAILAND.minLng || lng > THAILAND.maxLng || lat < THAILAND.minLat || lat > THAILAND.maxLat) {
    throw new DraftError(field, 'must be in Thailand');
  }
  return { lat: Math.round(lat * 1e7) / 1e7, lng: Math.round(lng * 1e7) / 1e7 };
}
function tri<K extends string>(v: unknown, field: string, keys: readonly K[]): Partial<Record<K, Tri>> {
  if (v === undefined || v === null) return {};
  const o = obj(v, field);
  const out: Partial<Record<K, Tri>> = {};
  for (const [k, val] of Object.entries(o)) {
    if (!keys.includes(k as K)) throw new DraftError(`${field}.${k}`, 'unknown key');
    out[k as K] = oneOf(val, `${field}.${k}`, ['yes', 'no', 'unknown'] as const);
  }
  return out;
}
function id(v: unknown, field: string): string {
  if (v === undefined || v === null || v === '') return randomUUID();
  if (typeof v !== 'string' || !UUID_RE.test(v)) throw new DraftError(field, 'must be a UUID');
  return v.toLowerCase();
}
function validTimezone(tz: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Shape validation for saving. New entrances/zones get stable UUIDs here. */
export function parseDraft(body: unknown): SiteDraft {
  const b = obj(body, 'body');
  const tz = str(b.timezone, 'timezone', 64) ?? 'Asia/Bangkok';
  if (!validTimezone(tz)) throw new DraftError('timezone', 'unknown timezone');
  const contact = b.contact === undefined || b.contact === null ? {} : obj(b.contact, 'contact');
  const zones = arr(b.zones, 'zones', 200).map((z, i) => {
    const o = obj(z, `zones[${i}]`);
    return {
      id: id(o.id, `zones[${i}].id`),
      nameTh: str(o.nameTh, `zones[${i}].nameTh`, 80, true)!,
      nameEn: str(o.nameEn, `zones[${i}].nameEn`, 80),
      kind: oneOf(o.kind, `zones[${i}].kind`, ZONE_KINDS, 'floor'),
      countable: o.countable === true,
      nominalCapacity: int(o.nominalCapacity, `zones[${i}].nominalCapacity`, 0, 100_000),
      parentId: o.parentId ? id(o.parentId, `zones[${i}].parentId`) : null,
    };
  });
  const zoneIds = new Set(zones.map((z) => z.id));
  if (zoneIds.size !== zones.length) throw new DraftError('zones', 'duplicate zone id');
  for (const z of zones) {
    if (z.parentId && !zoneIds.has(z.parentId)) throw new DraftError('zones', `parent of ${z.nameTh} not found`);
  }
  assertAcyclic(zones);

  const entrances = arr(b.entrances, 'entrances', 50).map((e, i) => {
    const o = obj(e, `entrances[${i}]`);
    return {
      id: id(o.id, `entrances[${i}].id`),
      nameTh: str(o.nameTh, `entrances[${i}].nameTh`, 80, true)!,
      nameEn: str(o.nameEn, `entrances[${i}].nameEn`, 80),
      point: point(o.point, `entrances[${i}].point`),
      direction: oneOf(o.direction, `entrances[${i}].direction`, ['entry', 'exit', 'both'] as const, 'both'),
      clearanceCm: int(o.clearanceCm, `entrances[${i}].clearanceCm`, 100, 1000),
      notes: str(o.notes, `entrances[${i}].notes`, 200),
    };
  });
  if (new Set(entrances.map((e) => e.id)).size !== entrances.length) throw new DraftError('entrances', 'duplicate entrance id');

  const rates = arr(b.rates, 'rates', 20).map((r, i) => {
    const o = obj(r, `rates[${i}]`);
    return {
      vehicleType: oneOf(o.vehicleType, `rates[${i}].vehicleType`, VEHICLE_KEYS, 'car'),
      labelTh: str(o.labelTh, `rates[${i}].labelTh`, 80, true)!,
      labelEn: str(o.labelEn, `rates[${i}].labelEn`, 80),
      baseAmountSatang: int(o.baseAmountSatang, `rates[${i}].baseAmountSatang`, 0, 100_000_000),
      unit: oneOf(o.unit, `rates[${i}].unit`, RATE_UNITS, 'hour'),
      conditionsTh: str(o.conditionsTh, `rates[${i}].conditionsTh`, 300),
      conditionsEn: str(o.conditionsEn, `rates[${i}].conditionsEn`, 300),
    };
  });

  const hours = arr(b.hours, 'hours', 28).map((h, i) => {
    const o = obj(h, `hours[${i}]`);
    const is24h = o.is24h === true;
    const opens = is24h ? '00:00' : str(o.opens, `hours[${i}].opens`, 5, true)!;
    const closes = is24h ? '00:00' : str(o.closes, `hours[${i}].closes`, 5, true)!;
    if (!TIME_RE.test(opens) || !TIME_RE.test(closes)) throw new DraftError(`hours[${i}]`, 'times must be HH:MM');
    const overnight = !is24h && closes <= opens;
    return { weekday: int(o.weekday, `hours[${i}].weekday`, 0, 6) ?? fail(`hours[${i}].weekday`), opens, closes, overnight, is24h };
  });

  return {
    nameTh: str(b.nameTh, 'nameTh', 120, true)!,
    nameEn: str(b.nameEn, 'nameEn', 120),
    addressTh: str(b.addressTh, 'addressTh', 300),
    addressEn: str(b.addressEn, 'addressEn', 300),
    province: str(b.province, 'province', 80),
    district: str(b.district, 'district', 80),
    point: point(b.point, 'point'),
    siteType: oneOf(b.siteType, 'siteType', SITE_TYPES),
    timezone: tz,
    aggregateMode: oneOf(b.aggregateMode, 'aggregateMode', ['site', 'zones'] as const, 'site'),
    aliases: arr(b.aliases, 'aliases', 10).map((a, i) => str(a, `aliases[${i}]`, 80, true)!),
    amenities: tri(b.amenities, 'amenities', AMENITY_KEYS),
    vehicleRules: tri(b.vehicleRules, 'vehicleRules', VEHICLE_KEYS),
    contact: { phone: str(contact.phone, 'contact.phone', 30) ?? undefined, website: httpsUrl(contact.website) },
    entrances,
    zones,
    rates,
    hours,
  };
}

/** Completeness rules checked at submit (moderators should not receive half-filled sites). */
export function submitProblems(d: SiteDraft): string[] {
  const p: string[] = [];
  if (d.entrances.length === 0) p.push('entrances: at least one entrance is required');
  for (const e of d.entrances) {
    if (distanceMeters(d.point, e.point) > 1500) p.push(`entrances: "${e.nameTh}" is more than 1.5 km from the site pin`);
  }
  if (d.aggregateMode === 'zones' && !d.zones.some((z) => z.countable)) p.push('zones: zone aggregation needs at least one countable zone');
  const countable = new Set(d.zones.filter((z) => z.countable).map((z) => z.id));
  for (const z of d.zones) {
    // Never count a parent and its child at the same time (no double count, LIVE-03).
    if (z.countable && z.parentId && hasCountableAncestor(z, d.zones, countable)) p.push(`zones: "${z.nameTh}" overlaps a countable parent`);
  }
  if (d.rates.length === 0) p.push('rates: add at least one rate (use unit "other" with conditions if not numeric)');
  return p;
}

function hasCountableAncestor(z: DraftZone, zones: DraftZone[], countable: Set<string>): boolean {
  let cur = z.parentId;
  while (cur) {
    if (countable.has(cur)) return true;
    cur = zones.find((x) => x.id === cur)?.parentId ?? null;
  }
  return false;
}

function assertAcyclic(zones: DraftZone[]) {
  const byId = new Map(zones.map((z) => [z.id, z]));
  for (const z of zones) {
    const seen = new Set<string>();
    let cur: string | null = z.id;
    while (cur) {
      if (seen.has(cur)) throw new DraftError('zones', 'zone hierarchy has a cycle');
      seen.add(cur);
      cur = byId.get(cur)?.parentId ?? null;
    }
  }
}

function httpsUrl(v: unknown): string | undefined {
  const s = str(v, 'contact.website', 200);
  if (!s) return undefined;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:') throw new Error();
    return u.toString();
  } catch {
    throw new DraftError('contact.website', 'must be an https URL');
  }
}

function fail(field: string): never {
  throw new DraftError(field, 'is required');
}

export function distanceMeters(a: DraftPoint, b: DraftPoint): number {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
