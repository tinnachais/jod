import type { Availability, AvailabilityState, OperatingState, Point } from './api';

export type Tone = 'green' | 'amber' | 'red' | 'grey';

export const TONE: Record<AvailabilityState, Tone> = { AVAILABLE: 'green', LIMITED: 'amber', FULL: 'red', UNKNOWN: 'grey' };

/** Headline is always text (state is never colour-only). Unknown is never shown as 0. */
export function availabilityHeadline(a: Availability): string {
  switch (a.state) {
    case 'AVAILABLE':
      return a.count != null ? `ว่าง ${a.count.toLocaleString('th-TH')} คัน` : 'มีที่ว่าง';
    case 'LIMITED':
      return a.count != null ? `ใกล้เต็ม · ว่าง ${a.count.toLocaleString('th-TH')} คัน` : 'ใกล้เต็ม';
    case 'FULL':
      return 'เต็ม';
    default:
      if (a.reason === 'STALE') return 'ข้อมูลเก่า ไม่ทราบที่ว่างตอนนี้';
      if (a.reason === 'INCOMPLETE_ZONES') return 'ข้อมูลบางโซนขาดหาย ไม่ทราบที่ว่างรวม';
      return 'ไม่ทราบข้อมูลที่ว่าง';
  }
}

/** Short label for map pins. */
export function pinLabel(a: Availability): string {
  if (a.state === 'FULL') return 'เต็ม';
  if ((a.state === 'AVAILABLE' || a.state === 'LIMITED') && a.count != null) return a.count > 999 ? '999+' : String(a.count);
  return '?';
}

export function sourceLine(a: Availability, now = Date.now()): string | null {
  if (a.source === 'NONE' || !a.observedAt) return null;
  const mins = Math.max(0, Math.round((now - Date.parse(a.observedAt)) / 60_000));
  const ago = mins < 1 ? 'เมื่อสักครู่' : mins < 60 ? `${mins} นาทีที่แล้ว` : `${Math.round(mins / 60)} ชม. ที่แล้ว`;
  return `${a.source === 'LIVE' ? 'ข้อมูลสดจากระบบลานจอด' : 'แจ้งโดยผู้ให้บริการ'} · อัปเดต${ago}`;
}

export const OPERATING: Record<OperatingState, { text: string; tone: Tone }> = {
  OPEN: { text: 'เปิดอยู่', tone: 'green' },
  CLOSED: { text: 'ปิดอยู่', tone: 'red' },
  UNKNOWN: { text: 'ไม่ทราบเวลาเปิด', tone: 'grey' },
};

export function distance(m: number | null): string | null {
  if (m == null) return null;
  return m < 1000 ? `${Math.round(m / 10) * 10} ม.` : `${(m / 1000).toLocaleString('th-TH', { maximumFractionDigits: 1 })} กม.`;
}

export const AMENITY: Record<string, string> = {
  ev: 'ที่ชาร์จ EV', accessible: 'ที่จอดผู้พิการ', covered: 'มีหลังคา', security: 'รปภ./CCTV', toilet: 'ห้องน้ำ', valet: 'บริการรับจอด',
  motorcycle_area: 'ที่จอดมอเตอร์ไซค์',
};
export const SITE_TYPE: Record<string, string> = {
  surface: 'ลานกลางแจ้ง', multi_storey: 'อาคารจอดรถ', mall: 'ห้างสรรพสินค้า', office: 'อาคารสำนักงาน', hotel: 'โรงแรม', hospital: 'โรงพยาบาล',
  transit: 'สถานีขนส่ง', airport: 'สนามบิน', other: 'อื่น ๆ',
};
export const VEHICLE: Record<string, string> = { car: 'รถยนต์', motorcycle: 'มอเตอร์ไซค์', ev: 'รถ EV', accessible: 'ผู้พิการ', van: 'รถตู้' };
export const DIRECTION: Record<string, string> = { both: 'เข้า-ออก', entry: 'ทางเข้าอย่างเดียว', exit: 'ทางออกอย่างเดียว' };
export const WEEKDAY = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

/** Turn-by-turn in the user's own maps app (no API key, nothing stored by JOD). */
export function directionsUrl(p: Point): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
}

export const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION =
  process.env.NEXT_PUBLIC_MAP_TILE_ATTRIBUTION ||
  '© ผู้ร่วมให้ข้อมูล <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';
