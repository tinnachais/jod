export type Tri = 'yes' | 'no' | 'unknown';
export interface Point { lat: number; lng: number }
export interface Entrance { id?: string; nameTh: string; nameEn?: string | null; point: Point; direction: 'entry' | 'exit' | 'both'; clearanceCm?: number | null; notes?: string | null }
export interface Zone { id?: string; nameTh: string; nameEn?: string | null; kind: 'building' | 'floor' | 'section' | 'lot'; countable: boolean; nominalCapacity?: number | null; parentId?: string | null }
export interface Rate { vehicleType: string; labelTh: string; labelEn?: string | null; baseAmountSatang: number | null; unit: 'hour' | 'day' | 'fixed' | 'month' | 'other'; conditionsTh?: string | null; conditionsEn?: string | null }
export interface Hours { weekday: number; opens: string; closes: string; overnight?: boolean; is24h: boolean }
export interface Draft {
  nameTh: string; nameEn?: string | null; addressTh?: string | null; addressEn?: string | null; province?: string | null; district?: string | null;
  point: Point; siteType: string; timezone?: string; aggregateMode: 'site' | 'zones'; aliases: string[];
  amenities: Record<string, Tri>; vehicleRules: Record<string, Tri>; contact: { phone?: string; website?: string };
  entrances: Entrance[]; zones: Zone[]; rates: Rate[]; hours: Hours[];
}
export interface DraftState { siteId: string; version: number; state: 'draft' | 'submitted' | 'published' | 'rejected'; draft: Draft; publicVersion: number; lifecycle: string; canEdit: boolean; lastRejection: string | null }
export interface SiteRow { id: string; orgId: string; orgName: string; slug: string; nameTh: string; lifecycle: string; publicVersion: number; openVersion: number | null; openState: string | null; lastRejection: string | null; canEdit: boolean; updatedAt: string }

export function emptyDraft(): Draft {
  return {
    nameTh: '', nameEn: '', addressTh: '', point: { lat: 13.7456, lng: 100.534 }, siteType: 'surface', aggregateMode: 'site', aliases: [],
    amenities: {}, vehicleRules: { car: 'yes' }, contact: {}, entrances: [], zones: [],
    rates: [{ vehicleType: 'car', labelTh: 'รถยนต์ รายชั่วโมง', baseAmountSatang: null, unit: 'hour' }],
    hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: '06:00', closes: '22:00', is24h: false })),
  };
}
