import { describe, expect, it } from 'vitest';
import { baseHourlySatang, formatBaht, rateLabel, RatePlanRow } from '../../src/discovery/rates';

const plan = (p: Partial<RatePlanRow>): RatePlanRow => ({
  id: 'x', vehicle_type: 'car', label_th: 'รถยนต์', label_en: 'Car', currency: 'THB', base_amount_satang: '3000', rate_unit: 'hour',
  supports_estimate: false, effective_from: new Date(), rules: {}, ...p,
});

describe('rates', () => {
  it('formats satang as baht', () => {
    expect(formatBaht(3000)).toBe('30');
    expect(formatBaht(2550)).toBe('25.50');
  });
  it('labels per locale', () => {
    expect(rateLabel(plan({}), 'th')).toBe('30 บาท/ชม.');
    expect(rateLabel(plan({}), 'en')).toBe('30 THB/hr');
    expect(rateLabel(plan({ rate_unit: 'other', base_amount_satang: null }), 'en')).toBe('Car');
  });
  it('only exposes a comparable hourly base for hourly plans', () => {
    expect(baseHourlySatang([plan({ rate_unit: 'day' })], 'car')).toBeNull();
    expect(baseHourlySatang([plan({})], 'car')).toBe(3000);
    expect(baseHourlySatang([plan({})], 'motorcycle')).toBeNull();
  });
});
