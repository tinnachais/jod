export const ROLE: Record<string, string> = {
  owner: 'เจ้าของ', org_admin: 'ผู้ดูแลองค์กร', site_manager: 'ผู้จัดการลาน', integration_engineer: 'ผู้เชื่อมระบบ', analyst: 'นักวิเคราะห์',
  moderator: 'ผู้ตรวจข้อมูล', support: 'ฝ่ายสนับสนุน', finance: 'การเงิน', platform_admin: 'ผู้ดูแลแพลตฟอร์ม', platform_ops: 'ฝ่ายปฏิบัติการ',
};
export const SITE_TYPE: Record<string, string> = {
  surface: 'ลานกลางแจ้ง', multi_storey: 'อาคารจอดรถ', mall: 'ห้างสรรพสินค้า', office: 'อาคารสำนักงาน', hotel: 'โรงแรม', hospital: 'โรงพยาบาล',
  transit: 'สถานีขนส่ง', airport: 'สนามบิน', other: 'อื่น ๆ',
};
export const AMENITY: Record<string, string> = {
  ev: 'ที่ชาร์จ EV', accessible: 'ที่จอดผู้พิการ', covered: 'มีหลังคา', security: 'รปภ./CCTV', toilet: 'ห้องน้ำ', valet: 'บริการรับจอด', motorcycle_area: 'ที่จอดมอเตอร์ไซค์',
};
export const VEHICLE: Record<string, string> = { car: 'รถยนต์', motorcycle: 'มอเตอร์ไซค์', ev: 'รถ EV', accessible: 'ผู้พิการ', van: 'รถตู้' };
export const UNIT: Record<string, string> = { hour: 'ต่อชั่วโมง', day: 'ต่อวัน', fixed: 'ต่อครั้ง', month: 'ต่อเดือน', other: 'อื่น ๆ (ระบุในเงื่อนไข)' };
export const ZONE_KIND: Record<string, string> = { building: 'อาคาร', floor: 'ชั้น', section: 'โซน', lot: 'ลาน' };
export const DIRECTION: Record<string, string> = { both: 'เข้า-ออก', entry: 'ทางเข้าอย่างเดียว', exit: 'ทางออกอย่างเดียว' };
export const WEEKDAY = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
export const TRI: Record<string, string> = { yes: 'มี', no: 'ไม่มี', unknown: 'ไม่ทราบ' };

/** Status chip: always text + colour (never colour alone). */
export function siteStatus(r: { lifecycle: string; openState: string | null; lastRejection: string | null; publicVersion: number }) {
  if (r.openState === 'submitted') return { text: 'รอตรวจ', tone: 'amber' as const };
  if (r.lastRejection) return { text: 'ถูกตีกลับ', tone: 'red' as const };
  if (r.openState === 'draft') return { text: r.publicVersion > 0 ? 'เผยแพร่แล้ว · มีร่างแก้ไข' : 'ร่าง', tone: 'grey' as const };
  if (r.lifecycle === 'published') return { text: 'เผยแพร่แล้ว', tone: 'green' as const };
  if (r.lifecycle === 'suspended') return { text: 'ระงับ', tone: 'red' as const };
  return { text: 'ร่าง', tone: 'grey' as const };
}

export function baht(satang: number | null | undefined) {
  if (satang == null) return '—';
  return `${(satang / 100).toLocaleString('th-TH', { maximumFractionDigits: 2 })} บาท`;
}

const ERROR_TH: Record<string, string> = {
  INCOMPLETE_DRAFT: 'ข้อมูลยังไม่ครบสำหรับส่งตรวจ',
  PENDING_REVIEW: 'ฉบับนี้รอทีม JOD ตรวจอยู่ ถอนกลับก่อนจึงจะแก้ได้',
  INVALID_DRAFT: 'ข้อมูลบางช่องไม่ถูกต้อง',
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้',
  NOT_FOUND: 'ไม่พบข้อมูล หรือคุณไม่มีสิทธิ์เข้าถึง',
  NO_DRAFT: 'ไม่มีฉบับร่างที่จะส่งหรือถอน',
  NOT_SUBMITTED: 'ฉบับนี้ไม่ได้อยู่ในสถานะรอตรวจ',
  ALREADY_DECIDED: 'รายการนี้มีการตัดสินไปแล้ว',
  ORG_NOT_VERIFIED: 'องค์กรนี้ยังไม่ผ่านการยืนยัน อนุมัติไม่ได้',
  SITE_CLOSED: 'ลานนี้ปิดใช้งานแล้ว',
  TOO_MANY_CLAIMS: 'มีคำขอยืนยันองค์กรค้างอยู่มากเกินไป',
  DUPLICATE_STREAM: 'สตรีมนี้ถูกผูกไว้แล้ว',
  AUTHORITY_CONFLICT: 'มีแหล่งข้อมูลหลักของเป้าหมายนี้อยู่แล้ว',
  ROLE_NOT_ALLOWED: 'องค์กรมอบบทบาทนี้ไม่ได้',
  CANNOT_CHANGE_SELF: 'แก้สิทธิ์ของตัวเองไม่ได้ ให้เจ้าของหรือผู้ดูแลคนอื่นทำ',
  LAST_OWNER: 'องค์กรต้องมีเจ้าของอย่างน้อย 1 คน',
  DUPLICATE_ROLE: 'คนนี้มีบทบาทนี้อยู่แล้ว',
  INVALID_SITES: 'เลือกได้เฉพาะลานขององค์กรนี้',
  TOO_MANY_INVITATIONS: 'มีคำเชิญค้างอยู่มากเกินไป ยกเลิกบางรายการก่อน',
  INVITATION_CLOSED: 'คำเชิญนี้ถูกใช้หรือยกเลิกไปแล้ว',
  INVITATION_USED: 'ลิงก์นี้ถูกใช้ไปแล้ว',
  INVITATION_REVOKED: 'ผู้เชิญยกเลิกลิงก์นี้แล้ว',
  INVITATION_EXPIRED: 'ลิงก์นี้หมดอายุแล้ว',
  ALREADY_MEMBER: 'คุณมีบทบาทนี้ในองค์กรอยู่แล้ว',
  ORG_NOT_ACTIVE: 'องค์กรนี้ยังไม่เปิดใช้งาน',
};

/** Thai text for an API error code; falls back to the API's (English) message. */
export function errorTh(code: string, fallback: string) {
  return ERROR_TH[code] ?? fallback;
}

/** Thai text for a submitProblems() line from the API. Unknown lines pass through unchanged. */
export function problemTh(p: string) {
  const rules: [RegExp, (m: RegExpMatchArray) => string][] = [
    [/^entrances: at least one entrance is required$/, () => 'ต้องมีทางเข้าอย่างน้อย 1 จุด (แท็บ “ทางเข้า”)'],
    [/^entrances: "(.+)" is more than 1\.5 km from the site pin$/, (m) => `ทางเข้า “${m[1]}” อยู่ห่างหมุดลานเกิน 1.5 กม. ตรวจพิกัดอีกครั้ง`],
    [/^zones: zone aggregation needs at least one countable zone$/, () => 'นับที่ว่างแบบรายโซนต้องมีโซนที่นับได้อย่างน้อย 1 โซน'],
    [/^zones: "(.+)" overlaps a countable parent$/, (m) => `โซน “${m[1]}” ซ้อนกับโซนแม่ที่นับอยู่แล้ว (จะนับซ้ำ)`],
    [/^rates: add at least one rate/, () => 'ต้องมีค่าบริการอย่างน้อย 1 รายการ (ถ้าไม่ใช่ตัวเลข เลือกหน่วย “อื่นๆ” แล้วใส่เงื่อนไข)'],
  ];
  for (const [re, f] of rules) {
    const m = p.match(re);
    if (m) return f(m);
  }
  return p;
}

/** sessionStorage key holding an invitation token between the invite link and sign-in (same tab only). */
export const PENDING_INVITE = 'jod.pendingInvite';
