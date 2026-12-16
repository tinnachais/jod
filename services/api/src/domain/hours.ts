/**
 * Operating state evaluation in the site's local timezone (acceptance SITE-02).
 * weekday: 0 = Sunday … 6 = Saturday (matches JS getDay and the schema CHECK 0..6).
 * Closures (dated exceptions) override the weekly schedule.
 */

export type OperatingState = 'OPEN' | 'CLOSED' | 'UNKNOWN';

export interface WeeklyInterval {
  weekday: number;
  opensAt: string; // 'HH:MM' or 'HH:MM:SS'
  closesAt: string;
  overnight: boolean;
  is24h: boolean;
}

export interface Closure {
  startAt: Date;
  endAt: Date;
}

interface LocalTime {
  weekday: number;
  minutes: number;
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function localTime(now: Date, timeZone: string): LocalTime {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const weekday = WEEKDAYS[get('weekday')];
  if (weekday === undefined) throw new Error(`Cannot resolve weekday in ${timeZone}`);
  return { weekday, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

function toMinutes(t: string): number {
  const [h, m] = t.split(':');
  return Number(h) * 60 + Number(m);
}

export function operatingState(
  intervals: WeeklyInterval[],
  closures: Closure[],
  now: Date,
  timeZone: string,
): OperatingState {
  if (closures.some((c) => c.startAt.getTime() <= now.getTime() && now.getTime() < c.endAt.getTime())) {
    return 'CLOSED';
  }
  if (intervals.length === 0) return 'UNKNOWN';
  const { weekday, minutes } = localTime(now, timeZone);
  const yesterday = (weekday + 6) % 7;
  for (const iv of intervals) {
    const opens = toMinutes(iv.opensAt);
    const closes = toMinutes(iv.closesAt);
    if (iv.weekday === weekday) {
      if (iv.is24h) return 'OPEN';
      if (iv.overnight ? minutes >= opens : minutes >= opens && minutes < closes) return 'OPEN';
    }
    // Overnight interval started yesterday and runs past midnight into today.
    if (iv.weekday === yesterday && iv.overnight && !iv.is24h && minutes < closes) return 'OPEN';
  }
  return 'CLOSED';
}
