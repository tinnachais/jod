import { describe, expect, it } from 'vitest';
import { validateEvent } from '../../src/connect/event';
import { NonceCache, sign, signatureMatches, stringToSign, timestampAcceptable } from '../../src/connect/hmac';

const now = new Date('2026-12-16T10:00:00Z');
const ok = { eventId: 'demo-event-000021', externalStreamId: 'demo-site-001:all', sequence: 21, observedAt: '2026-12-16T10:00:00Z',
  capacity: 150, occupied: 108, available: 42 };

describe('HMAC signing', () => {
  it('builds the documented string to sign', () => {
    expect(stringToSign('post', '/v1/connect/events/availability', 'T', 'N', '')).toBe(
      'POST\n/v1/connect/events/availability\nT\nN\ne3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });
  it('verifies and rejects tampering', () => {
    const s = sign('secret-secret-123', 'POST', '/p', 'T', 'N', '{"a":1}');
    expect(signatureMatches(s, s)).toBe(true);
    expect(signatureMatches(s, sign('secret-secret-123', 'POST', '/p', 'T', 'N', '{"a":2}'))).toBe(false);
    expect(signatureMatches(s, 'zz')).toBe(false);
  });
  it('accepts timestamps within ±300 s only', () => {
    expect(timestampAcceptable('2026-12-16T10:04:59Z', now)).toBe(true);
    expect(timestampAcceptable('2026-12-16T09:54:59Z', now)).toBe(false);
    expect(timestampAcceptable('2026-12-16 10:00:00', now)).toBe(false);
  });
  it('nonce cache rejects replay within TTL and forgets after', () => {
    const c = new NonceCache(1000);
    expect(c.claim('k', 'n', 0)).toBe(true);
    expect(c.claim('k', 'n', 500)).toBe(false);
    expect(c.claim('k2', 'n', 500)).toBe(true);
    expect(c.claim('k', 'n', 1500)).toBe(true);
  });
});

describe('validateEvent (LIVE-02b)', () => {
  it('accepts the documented sample', () => {
    expect(validateEvent(ok, now).ok).toBe(true);
  });
  it.each([
    ['future observedAt', { observedAt: '2026-12-16T10:01:00Z' }, 'FUTURE_OBSERVED_AT'],
    ['negative count', { available: -1, occupied: 151 }, 'NEGATIVE_COUNT'],
    ['over capacity', { available: 151, occupied: null }, 'OVER_CAPACITY'],
    ['mismatched total', { occupied: 100 }, 'COUNT_MISMATCH'],
    ['no count', { available: null, occupied: null }, 'NO_COUNT'],
    ['non-integer', { available: 4.5 }, 'INVALID_COUNT'],
    ['plate smuggled in', { plate: 'กข1234' }, 'UNEXPECTED_FIELDS'],
    ['bad sequence', { sequence: -1 }, 'INVALID_SEQUENCE'],
  ])('rejects %s', (_n, patch, code) => {
    const v = validateEvent({ ...ok, ...patch }, now);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.code).toBe(code);
  });
  it('allows a 30 s source clock lead', () => {
    expect(validateEvent({ ...ok, observedAt: '2026-12-16T10:00:29Z' }, now).ok).toBe(true);
  });
});
