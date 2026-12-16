import { describe, expect, it } from 'vitest';
import { operatingState, WeeklyInterval } from '../../src/domain/hours';

const TZ = 'Asia/Bangkok'; // UTC+7
// 2026-12-16 is a Wednesday (weekday 3).
const at = (bkk: string) => new Date(`${bkk}+07:00`);
const day = (weekday: number, opensAt: string, closesAt: string, extra: Partial<WeeklyInterval> = {}): WeeklyInterval => ({
  weekday, opensAt, closesAt, overnight: false, is24h: false, ...extra,
});

describe('operatingState (SITE-02)', () => {
  it('evaluates in the site timezone, not UTC', () => {
    const iv = [day(3, '06:00', '22:00')];
    expect(operatingState(iv, [], at('2026-12-16T06:30:00'), TZ)).toBe('OPEN'); // 23:30 UTC Tuesday
    expect(operatingState(iv, [], at('2026-12-16T05:59:00'), TZ)).toBe('CLOSED');
    expect(operatingState(iv, [], at('2026-12-16T22:00:00'), TZ)).toBe('CLOSED'); // close is exclusive
  });
  it('handles overnight intervals across midnight', () => {
    const iv = [day(3, '18:00', '02:00', { overnight: true })];
    expect(operatingState(iv, [], at('2026-12-16T23:00:00'), TZ)).toBe('OPEN');
    expect(operatingState(iv, [], at('2026-12-17T01:59:00'), TZ)).toBe('OPEN'); // Thursday early morning
    expect(operatingState(iv, [], at('2026-12-17T02:00:00'), TZ)).toBe('CLOSED');
    expect(operatingState(iv, [], at('2026-12-16T01:00:00'), TZ)).toBe('CLOSED'); // Tuesday had no interval
  });
  it('24h days', () => {
    expect(operatingState([day(3, '00:00', '00:00', { is24h: true })], [], at('2026-12-16T03:00:00'), TZ)).toBe('OPEN');
  });
  it('closure overrides the weekly schedule', () => {
    const closure = { startAt: at('2026-12-16T00:00:00'), endAt: at('2026-12-17T00:00:00') };
    expect(operatingState([day(3, '00:00', '00:00', { is24h: true })], [closure], at('2026-12-16T12:00:00'), TZ)).toBe('CLOSED');
  });
  it('no schedule is UNKNOWN', () => {
    expect(operatingState([], [], at('2026-12-16T12:00:00'), TZ)).toBe('UNKNOWN');
  });
});
