import { describe, expect, it } from 'vitest';
import { canEditSite, canReadSite, isModerator, Principal } from '../../src/auth/access';
import { parseDraft, submitProblems } from '../../src/operator/site-draft';

const base = {
  nameTh: 'ลาน', point: { lat: 13.74, lng: 100.53 }, siteType: 'surface',
  entrances: [{ nameTh: 'เข้า', point: { lat: 13.7401, lng: 100.5301 } }],
  rates: [{ labelTh: 'รถยนต์', baseAmountSatang: 2000, unit: 'hour' }],
};

describe('parseDraft', () => {
  it('fills defaults and assigns stable ids', () => {
    const d = parseDraft(base);
    expect(d).toMatchObject({ timezone: 'Asia/Bangkok', aggregateMode: 'site' });
    expect(d.entrances[0]!.id).toMatch(/^[0-9a-f-]{36}$/);
  });
  it('marks closing before opening as overnight', () => {
    const d = parseDraft({ ...base, hours: [{ weekday: 5, opens: '18:00', closes: '02:00' }] });
    expect(d.hours[0]).toMatchObject({ overnight: true, is24h: false });
  });
  it.each([
    [{ point: { lat: 0, lng: 0 } }, 'point'],
    [{ siteType: 'castle' }, 'siteType'],
    [{ contact: { website: 'http://x.test' } }, 'contact.website'],
    [{ hours: [{ weekday: 1, opens: '25:00', closes: '01:00' }] }, 'hours[0]'],
    [{ timezone: 'Mars/Olympus' }, 'timezone'],
  ])('rejects %j', (patch, field) => {
    expect(() => parseDraft({ ...base, ...patch })).toThrowError(expect.objectContaining({ field }));
  });
  it('rejects zone cycles', () => {
    const a = '11111111-1111-4111-8111-111111111111';
    const b = '22222222-2222-4222-8222-222222222222';
    expect(() => parseDraft({ ...base, zones: [{ id: a, nameTh: 'A', parentId: b }, { id: b, nameTh: 'B', parentId: a }] })).toThrow(/cycle/);
  });
});

describe('submitProblems', () => {
  it('requires entrances near the pin and a rate', () => {
    expect(submitProblems(parseDraft(base))).toEqual([]);
    expect(submitProblems(parseDraft({ ...base, entrances: [], rates: [] }))).toHaveLength(2);
    expect(submitProblems(parseDraft({ ...base, entrances: [{ nameTh: 'ไกล', point: { lat: 13.8, lng: 100.6 } }] }))[0]).toMatch(/1.5 km/);
  });
  it('refuses double counting a parent and child zone (LIVE-03)', () => {
    const p = '33333333-3333-4333-8333-333333333333';
    const d = parseDraft({ ...base, aggregateMode: 'zones', zones: [{ id: p, nameTh: 'อาคาร', countable: true }, { nameTh: 'ชั้น 1', countable: true, parentId: p }] });
    expect(submitProblems(d)).toEqual([expect.stringContaining('overlaps')]);
  });
});

describe('access', () => {
  const m = (orgId: string, role: string, extra: object = {}) => ({ memberId: 'x', orgId, orgKind: 'operator', orgStatus: 'verified', role, siteIds: [], ...extra });
  const p = (...ms: object[]): Principal => ({ userId: 'u', displayName: null, memberships: ms as Principal['memberships'] });
  const site = { id: 's1', orgId: 'o1' };
  it('scopes by org and assigned sites', () => {
    expect(canEditSite(p(m('o1', 'owner')), site)).toBe(true);
    expect(canEditSite(p(m('o2', 'owner')), site)).toBe(false);
    expect(canEditSite(p(m('o1', 'site_manager', { siteIds: ['s1'] })), site)).toBe(true);
    expect(canEditSite(p(m('o1', 'site_manager', { siteIds: ['s9'] })), site)).toBe(false);
    expect(canReadSite(p(m('o1', 'analyst')), site)).toBe(true);
  });
  it('suspended or pending orgs grant nothing', () => {
    expect(canEditSite(p(m('o1', 'owner', { orgStatus: 'suspended' })), site)).toBe(false);
    expect(canEditSite(p(m('o1', 'owner', { orgStatus: 'pending' })), site)).toBe(false);
  });
  it('platform roles only count in a platform org', () => {
    expect(isModerator(p(m('o1', 'moderator')))).toBe(false);
    expect(isModerator(p(m('pf', 'moderator', { orgKind: 'platform' })))).toBe(true);
  });
});
