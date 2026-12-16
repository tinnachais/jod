/**
 * Availability computation (docs/handoff/Architecture.md "Availability calculation").
 * Pure functions: `now` is always injected so freshness is deterministic in tests.
 *
 * Rules enforced here:
 *  - Freshness is computed on read; a stale reading becomes UNKNOWN with count null.
 *  - Unknown is null, never 0. FULL only from a fresh authoritative zero.
 *  - Zone aggregation sums only non-overlapping countable zones; one missing/stale zone
 *    makes the parent count unknown (coverage PARTIAL), never a partial sum shown as total.
 */

export type AvailabilityState = 'AVAILABLE' | 'LIMITED' | 'FULL' | 'UNKNOWN';
export type AvailabilitySource = 'LIVE' | 'OPERATOR_REPORTED' | 'NONE';
export type Coverage = 'COMPLETE' | 'PARTIAL' | 'NONE';

export interface Availability {
  state: AvailabilityState;
  count: number | null;
  capacity: number | null;
  source: AvailabilitySource;
  coverage: Coverage;
  observedAt: string | null;
  freshUntil: string | null;
  reason?: string;
}

/** Latest accepted reading for one authoritative source mapping. */
export interface LatestReading {
  source: Exclude<AvailabilitySource, 'NONE'>;
  observedAt: Date;
  freshUntil: Date;
  capacity: number | null;
  occupied: number | null;
  available: number | null;
}

export const MIN_LIMITED_THRESHOLD = 5;

/** count > max(5, ceil(capacity*10%)) → AVAILABLE; 1..threshold → LIMITED; 0 → FULL. */
export function stateForCount(count: number, capacity: number | null): Exclude<AvailabilityState, 'UNKNOWN'> {
  if (count <= 0) return 'FULL';
  const threshold =
    capacity != null && capacity > 0
      ? Math.max(MIN_LIMITED_THRESHOLD, Math.ceil(capacity * 0.1))
      : MIN_LIMITED_THRESHOLD;
  return count > threshold ? 'AVAILABLE' : 'LIMITED';
}

/** available if given; else capacity − occupied when both are known for the same scope. */
export function availableCount(r: Pick<LatestReading, 'capacity' | 'occupied' | 'available'>): number | null {
  if (r.available != null) return r.available;
  if (r.capacity != null && r.occupied != null && r.occupied <= r.capacity) return r.capacity - r.occupied;
  return null;
}

export function noSource(reason = 'NO_SOURCE'): Availability {
  return {
    state: 'UNKNOWN',
    count: null,
    capacity: null,
    source: 'NONE',
    coverage: 'NONE',
    observedAt: null,
    freshUntil: null,
    reason,
  };
}

export function fromReading(r: LatestReading | null | undefined, now: Date): Availability {
  if (!r) return noSource();
  const base = {
    source: r.source,
    observedAt: r.observedAt.toISOString(),
    freshUntil: r.freshUntil.toISOString(),
  };
  if (now.getTime() >= r.freshUntil.getTime()) {
    return { ...base, state: 'UNKNOWN', count: null, capacity: r.capacity, coverage: 'NONE', reason: 'STALE' };
  }
  const count = availableCount(r);
  if (count == null) {
    return { ...base, state: 'UNKNOWN', count: null, capacity: r.capacity, coverage: 'NONE', reason: 'NO_COUNT' };
  }
  return { ...base, state: stateForCount(count, r.capacity), count, capacity: r.capacity, coverage: 'COMPLETE' };
}

/**
 * Aggregate counted zones into a site figure. `zones` lists every countable zone of the site,
 * each with its latest authoritative reading (or null if it has none).
 */
export function aggregateZones(zones: Array<LatestReading | null>, now: Date): Availability {
  if (zones.length === 0) return noSource();
  const parts = zones.map((z) => fromReading(z, now));
  const known = parts.filter((p) => p.count != null);
  if (known.length === 0) {
    const anyStale = parts.some((p) => p.reason === 'STALE');
    return { ...noSource(anyStale ? 'STALE' : 'NO_SOURCE'), source: anyStale ? pickSource(zones) : 'NONE' };
  }
  const observed = minDate(known.map((p) => p.observedAt!));
  const freshUntil = minDate(known.map((p) => p.freshUntil!));
  const source = pickSource(zones);
  if (known.length < parts.length) {
    return {
      state: 'UNKNOWN',
      count: null,
      capacity: null,
      source,
      coverage: 'PARTIAL',
      observedAt: observed,
      freshUntil,
      reason: 'INCOMPLETE_ZONES',
    };
  }
  const count = known.reduce((s, p) => s + (p.count ?? 0), 0);
  const capsKnown = known.every((p) => p.capacity != null);
  const capacity = capsKnown ? known.reduce((s, p) => s + (p.capacity ?? 0), 0) : null;
  return {
    state: stateForCount(count, capacity),
    count,
    capacity,
    source,
    coverage: 'COMPLETE',
    observedAt: observed,
    freshUntil,
  };
}

function pickSource(zones: Array<LatestReading | null>): Exclude<AvailabilitySource, 'NONE'> {
  // Any operator-reported part downgrades the whole figure's provenance label.
  return zones.some((z) => z?.source === 'OPERATOR_REPORTED') ? 'OPERATOR_REPORTED' : 'LIVE';
}

function minDate(isoDates: string[]): string {
  return isoDates.reduce((a, b) => (Date.parse(a) <= Date.parse(b) ? a : b));
}
