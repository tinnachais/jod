/** Public discovery API (x-access: public). Shapes mirror services/api/src/discovery. */

export const PUBLIC_API = process.env.NEXT_PUBLIC_JOD_API ?? 'http://localhost:3000/v1';
/** Server-side rendering may reach the API on an internal address (Docker network). */
const SERVER_API = process.env.JOD_API_INTERNAL || PUBLIC_API;

export type AvailabilityState = 'AVAILABLE' | 'LIMITED' | 'FULL' | 'UNKNOWN';
export type OperatingState = 'OPEN' | 'CLOSED' | 'UNKNOWN';
export type Tri = 'YES' | 'NO' | 'UNKNOWN';

export interface Point {
  lat: number;
  lng: number;
}

export interface Availability {
  state: AvailabilityState;
  count: number | null;
  capacity: number | null;
  source: 'LIVE' | 'OPERATOR_REPORTED' | 'NONE';
  coverage: 'COMPLETE' | 'PARTIAL' | 'NONE';
  observedAt: string | null;
  freshUntil: string | null;
  reason?: string;
}

export interface SiteSummary {
  id: string;
  slug: string;
  name: string;
  point: Point;
  address: string | null;
  distanceMeters: number | null;
  operatingState: OperatingState;
  availability: Availability;
  rateLabel: string | null;
  baseRateSatang: number | null;
  amenities: Record<string, Tri>;
}

export interface SiteDetail extends SiteSummary {
  timezone: string;
  siteType: string;
  vehicleRules: Record<string, string>;
  updatedAt: string;
  entrances: { id: string; name: string; point: Point; direction: 'both' | 'entry' | 'exit'; clearanceCm: number | null; notes: string | null }[];
  rates: { id: string; label: string; displayAmount: string; vehicleType: string; conditions: string | null }[];
  hours: { weekday: number; opens: string; closes: string; overnight: boolean; is24h: boolean }[];
  zoneAvailability: { id: string; name: string; availability: Availability }[];
}

export interface SearchParams {
  lat: number;
  lng: number;
  q?: string;
  availableOnly?: boolean;
  openOnly?: boolean;
  evOnly?: boolean;
}

/** Browser: sites near a point, nearest first. */
export async function searchSites(p: SearchParams, signal?: AbortSignal): Promise<SiteSummary[]> {
  const u = new URL(`${PUBLIC_API}/sites`);
  u.searchParams.set('lat', String(p.lat));
  u.searchParams.set('lng', String(p.lng));
  u.searchParams.set('radiusMeters', '20000');
  u.searchParams.set('sort', p.q ? 'relevance' : 'distance');
  u.searchParams.set('limit', '50');
  if (p.q) u.searchParams.set('q', p.q);
  if (p.availableOnly) u.searchParams.set('availableOnly', 'true');
  if (p.openOnly) u.searchParams.set('openOnly', 'true');
  if (p.evOnly) u.searchParams.set('evOnly', 'true');
  const res = await fetch(u, { signal, cache: 'no-store' });
  if (!res.ok) throw new Error(`search failed (${res.status})`);
  return ((await res.json()) as { items: SiteSummary[] }).items;
}

/** Browser: live availability for one site. */
export async function fetchAvailability(id: string, signal?: AbortSignal): Promise<Availability> {
  const res = await fetch(`${PUBLIC_API}/sites/${encodeURIComponent(id)}/availability`, { signal, cache: 'no-store' });
  if (!res.ok) throw new Error(`availability failed (${res.status})`);
  return (await res.json()) as Availability;
}

/** Server: published site detail, or null when it does not exist / is not published. */
export async function getSite(id: string): Promise<SiteDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const res = await fetch(`${SERVER_API}/sites/${id}`, { next: { revalidate: 15 } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`site ${id} failed (${res.status})`);
  return (await res.json()) as SiteDetail;
}
