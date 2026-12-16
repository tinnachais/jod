import { describe, expect, it } from 'vitest';
import { aggregateZones, fromReading, LatestReading, stateForCount } from '../../src/domain/availability';

const now = new Date('2026-12-16T10:00:00Z');
const r = (p: Partial<LatestReading> = {}): LatestReading => ({
  source: 'LIVE',
  observedAt: new Date('2026-12-16T09:59:30Z'),
  freshUntil: new Date('2026-12-16T10:01:30Z'),
  capacity: 150,
  occupied: 108,
  available: 42,
  ...p,
});

describe('stateForCount (Architecture.md thresholds)', () => {
  it('uses max(5, ceil(10% capacity))', () => {
    expect(stateForCount(0, 150)).toBe('FULL');
    expect(stateForCount(1, 150)).toBe('LIMITED');
    expect(stateForCount(15, 150)).toBe('LIMITED'); // threshold ceil(15)=15
    expect(stateForCount(16, 150)).toBe('AVAILABLE');
    expect(stateForCount(5, 20)).toBe('LIMITED'); // min threshold 5
    expect(stateForCount(6, 20)).toBe('AVAILABLE');
  });
  it('falls back to threshold 5 without capacity', () => {
    expect(stateForCount(5, null)).toBe('LIMITED');
    expect(stateForCount(6, null)).toBe('AVAILABLE');
  });
});

describe('fromReading (LIVE-02)', () => {
  it('fresh positive count', () => {
    expect(fromReading(r(), now)).toMatchObject({ state: 'AVAILABLE', count: 42, capacity: 150, source: 'LIVE', coverage: 'COMPLETE' });
  });
  it('fresh zero is FULL', () => {
    expect(fromReading(r({ available: 0, occupied: 150 }), now).state).toBe('FULL');
  });
  it('after TTL the count is null and state UNKNOWN, keeping provenance', () => {
    const a = fromReading(r({ freshUntil: new Date('2026-12-16T10:00:00Z') }), now);
    expect(a).toMatchObject({ state: 'UNKNOWN', count: null, source: 'LIVE', reason: 'STALE' });
    expect(a.observedAt).toBe('2026-12-16T09:59:30.000Z');
  });
  it('no source → NONE, null not 0', () => {
    expect(fromReading(null, now)).toMatchObject({ state: 'UNKNOWN', count: null, capacity: null, source: 'NONE', coverage: 'NONE' });
  });
  it('derives capacity − occupied when available is missing', () => {
    expect(fromReading(r({ available: null, capacity: 40, occupied: 37 }), now)).toMatchObject({ count: 3, state: 'LIMITED' });
  });
  it('occupancy-only without capacity is unknown, never guessed', () => {
    expect(fromReading(r({ available: null, capacity: null, occupied: 10 }), now)).toMatchObject({ state: 'UNKNOWN', count: null });
  });
  it('operator-reported keeps its label', () => {
    expect(fromReading(r({ source: 'OPERATOR_REPORTED' }), now).source).toBe('OPERATOR_REPORTED');
  });
});

describe('aggregateZones (LIVE-03)', () => {
  it('sums fresh countable zones', () => {
    const a = aggregateZones([r({ capacity: 120, available: 12, occupied: 108 }), r({ capacity: 200, available: 30, occupied: 170 })], now);
    expect(a).toMatchObject({ count: 42, capacity: 320, state: 'AVAILABLE', coverage: 'COMPLETE' });
  });
  it('one missing zone makes the total unknown with PARTIAL coverage', () => {
    const a = aggregateZones([r({ capacity: 120, available: 12 }), null], now);
    expect(a).toMatchObject({ state: 'UNKNOWN', count: null, coverage: 'PARTIAL', reason: 'INCOMPLETE_ZONES' });
  });
  it('one stale zone also makes the total unknown', () => {
    const a = aggregateZones([r(), r({ freshUntil: new Date('2026-12-16T09:00:00Z') })], now);
    expect(a).toMatchObject({ state: 'UNKNOWN', count: null, coverage: 'PARTIAL' });
  });
  it('all stale → STALE', () => {
    const old = new Date('2026-12-16T09:00:00Z');
    expect(aggregateZones([r({ freshUntil: old }), r({ freshUntil: old })], now)).toMatchObject({ state: 'UNKNOWN', reason: 'STALE' });
  });
  it('capacity unknown when any zone lacks it', () => {
    expect(aggregateZones([r({ capacity: null, occupied: null, available: 3 }), r()], now)).toMatchObject({ count: 45, capacity: null });
  });
});
