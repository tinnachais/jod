export interface Mapping { id: string; externalStreamId: string; siteId: string; siteName: string; zoneId: string | null; zoneName: string | null; vehicleType: string; authoritative: boolean; enabled: boolean; freshnessSeconds: number; lastObservedAt: string | null; fresh: boolean; available: number | null; capacity: number | null }
export interface Integration { id: string; orgId: string; name: string; kind: string; enabled: boolean; hasCredential: boolean; lastReceivedAt: string | null; eventsLastHour: number; canManage: boolean; mappings: Mapping[] }
export const KIND: Record<string, string> = { pss_go: 'PSS GO', pss_go_x: 'PSS GO X', pss_go_s: 'PSS GO S', third_party: 'ระบบอื่น', manual: 'แจ้งเอง (ผู้ดูแลลาน)' };

export function integrationStatus(i: Integration) {
  if (!i.enabled && !i.hasCredential) return { text: 'รอ JOD ตรวจสอบ', tone: 'amber' as const };
  if (!i.enabled) return { text: 'ปิดใช้งาน', tone: 'red' as const };
  if (!i.lastReceivedAt) return { text: 'เปิดแล้ว · ยังไม่มีข้อมูลเข้า', tone: 'grey' as const };
  return { text: 'ทำงาน', tone: 'green' as const };
}

export function mappingStatus(m: Mapping) {
  if (!m.authoritative) return { text: 'เสนอแล้ว · ยังไม่ใช่แหล่งหลัก', tone: 'grey' as const };
  if (!m.lastObservedAt) return { text: 'แหล่งหลัก · ยังไม่มีข้อมูล', tone: 'amber' as const };
  if (!m.fresh) return { text: 'ข้อมูลเก่า (แอปแสดง “ไม่ทราบ”)', tone: 'red' as const };
  return { text: 'สด', tone: 'green' as const };
}
