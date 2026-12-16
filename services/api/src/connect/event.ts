/** Availability event payload validation (OpenAPI #/components/schemas/Event + API.md rules). */

export interface AvailabilityEvent {
  eventId: string;
  externalStreamId: string;
  sequence: number;
  observedAt: Date;
  capacity: number | null;
  occupied: number | null;
  available: number | null;
}

export const MAX_FUTURE_SKEW_MS = 30_000;
const ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;
const RFC3339_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const ALLOWED_KEYS = new Set(['eventId', 'externalStreamId', 'sequence', 'observedAt', 'capacity', 'occupied', 'available']);

export type ValidationResult = { ok: true; event: AvailabilityEvent } | { ok: false; code: string; message: string };

function fail(code: string, message: string): ValidationResult {
  return { ok: false, code, message };
}

function count(v: unknown): number | null | undefined {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'number' || !Number.isSafeInteger(v)) return undefined;
  return v;
}

export function validateEvent(body: unknown, now: Date): ValidationResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return fail('INVALID_BODY', 'JSON object expected');
  const b = body as Record<string, unknown>;
  // Reject unexpected fields so vehicle-level / identity data cannot slip in.
  const extra = Object.keys(b).filter((k) => !ALLOWED_KEYS.has(k));
  if (extra.length) return fail('UNEXPECTED_FIELDS', `Unexpected fields: ${extra.join(', ')}`);

  if (typeof b.eventId !== 'string' || !ID_RE.test(b.eventId)) return fail('INVALID_EVENT_ID', 'eventId invalid');
  if (typeof b.externalStreamId !== 'string' || !ID_RE.test(b.externalStreamId)) {
    return fail('INVALID_STREAM_ID', 'externalStreamId invalid');
  }
  if (typeof b.sequence !== 'number' || !Number.isSafeInteger(b.sequence) || b.sequence < 0) {
    return fail('INVALID_SEQUENCE', 'sequence must be a non-negative integer');
  }
  if (typeof b.observedAt !== 'string' || !RFC3339_UTC.test(b.observedAt) || !Number.isFinite(Date.parse(b.observedAt))) {
    return fail('INVALID_OBSERVED_AT', 'observedAt must be RFC3339 UTC');
  }
  const observedAt = new Date(b.observedAt);
  if (observedAt.getTime() > now.getTime() + MAX_FUTURE_SKEW_MS) return fail('FUTURE_OBSERVED_AT', 'observedAt is in the future');

  const capacity = count(b.capacity);
  const occupied = count(b.occupied);
  const available = count(b.available);
  if (capacity === undefined || occupied === undefined || available === undefined) {
    return fail('INVALID_COUNT', 'counts must be integers or null');
  }
  if ((capacity ?? 0) < 0 || (occupied ?? 0) < 0 || (available ?? 0) < 0) return fail('NEGATIVE_COUNT', 'counts must be ≥ 0');
  if (capacity != null && available != null && available > capacity) return fail('OVER_CAPACITY', 'available exceeds capacity');
  if (capacity != null && occupied != null && occupied > capacity) return fail('OVER_CAPACITY', 'occupied exceeds capacity');
  if (capacity != null && occupied != null && available != null && occupied + available !== capacity) {
    return fail('COUNT_MISMATCH', 'occupied + available must equal capacity');
  }
  if (available == null && (capacity == null || occupied == null)) {
    return fail('NO_COUNT', 'available, or capacity and occupied, required');
  }
  return {
    ok: true,
    event: { eventId: b.eventId, externalStreamId: b.externalStreamId, sequence: b.sequence, observedAt, capacity, occupied, available },
  };
}
