export type Locale = 'th' | 'en';

export interface RatePlanRow {
  id: string;
  vehicle_type: string;
  label_th: string;
  label_en: string | null;
  currency: string;
  base_amount_satang: string | number | null; // pg returns bigint as string
  rate_unit: 'hour' | 'day' | 'fixed' | 'month' | 'other' | null;
  supports_estimate: boolean;
  effective_from: Date;
  rules: Record<string, unknown>;
}

export function satang(v: string | number | null): number | null {
  if (v === null) return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isSafeInteger(n) ? n : null;
}

export function formatBaht(amountSatang: number): string {
  const baht = amountSatang / 100;
  return amountSatang % 100 === 0 ? baht.toLocaleString('en-US') : baht.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const UNIT: Record<Locale, Record<string, string>> = {
  th: { hour: 'บาท/ชม.', day: 'บาท/วัน', month: 'บาท/เดือน', fixed: 'บาท/ครั้ง' },
  en: { hour: 'THB/hr', day: 'THB/day', month: 'THB/month', fixed: 'THB/entry' },
};

export function rateLabel(plan: RatePlanRow, locale: Locale): string {
  const amount = satang(plan.base_amount_satang);
  const unit = plan.rate_unit ? UNIT[locale][plan.rate_unit] : undefined;
  if (amount == null || !unit) return (locale === 'en' && plan.label_en) || plan.label_th;
  if (amount === 0) return locale === 'en' ? 'Free' : 'ฟรี';
  return `${formatBaht(amount)} ${unit}`;
}

/** Comparable base hourly rate for the vehicle type, or null when not modelled (never inferred). */
export function baseHourlySatang(plans: RatePlanRow[], vehicleType: string): number | null {
  const p = plans.find((r) => r.vehicle_type === vehicleType && r.rate_unit === 'hour');
  return p ? satang(p.base_amount_satang) : null;
}

export function primaryPlan(plans: RatePlanRow[], vehicleType: string): RatePlanRow | undefined {
  return plans.find((r) => r.vehicle_type === vehicleType) ?? plans[0];
}
