import { SignJWT } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { devToken } from '../../scripts/dev-token';
import { SEED } from '../../scripts/seed';
import { DEV_AUTH_SECRET, setup } from './harness';

let app: Awaited<ReturnType<typeof setup>>['app'];
const U = SEED.users;
const tokens: Record<string, string> = {};
const http = () => request(app.getHttpServer());
const as = (who: keyof typeof U) => ({ Authorization: `Bearer ${tokens[who]}` });

beforeAll(async () => {
  ({ app } = await setup());
  for (const [k, u] of Object.entries(U)) tokens[k] = await devToken(u.sub, DEV_AUTH_SECRET);
});
afterAll(async () => app?.close());

const newSite = (over: Record<string, unknown> = {}) => ({
  nameTh: 'ลานจอด ตัวอย่าง ใหม่',
  nameEn: 'Sample New Lot',
  addressTh: 'ถ.ตัวอย่าง ปทุมวัน',
  point: { lat: 13.7441, lng: 100.5312 },
  siteType: 'surface',
  amenities: { ev: 'no', accessible: 'yes' },
  vehicleRules: { car: 'yes' },
  entrances: [{ nameTh: 'ทางเข้าหลัก', point: { lat: 13.7443, lng: 100.5313 }, direction: 'both', clearanceCm: 220 }],
  rates: [{ vehicleType: 'car', labelTh: 'รถยนต์ รายชั่วโมง', baseAmountSatang: 2500, unit: 'hour' }],
  hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: '06:00', closes: '23:00' })),
  ...over,
});

describe('AUTH-01 authentication', () => {
  it('public read works without a token; protected routes need one', async () => {
    await http().get(`/v1/sites/${SEED.sites.A}`).expect(200);
    await http().get('/v1/operator/sites').expect(401);
    await http().get('/v1/operator/sites').set('Authorization', 'Bearer garbage').expect(401);
  });
  it('rejects expired and wrongly signed tokens', async () => {
    const key = new TextEncoder().encode(DEV_AUTH_SECRET);
    const expired = await new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setIssuer('jod-dev').setAudience('jod-api')
      .setSubject('dev-owner').setIssuedAt(1).setExpirationTime(2).sign(key);
    await http().get('/v1/me').set('Authorization', `Bearer ${expired}`).expect(401);
    const forged = await devToken('dev-admin', 'some-other-secret-0123456789');
    await http().get('/v1/me').set('Authorization', `Bearer ${forged}`).expect(401);
  });
  it('/me returns server-resolved memberships', async () => {
    const res = await http().get('/v1/me').set(as('siteManager')).expect(200);
    expect(res.body.memberships).toEqual([expect.objectContaining({ orgId: SEED.operatorOrg, role: 'site_manager', siteIds: [SEED.sites.B] })]);
    expect(res.body.capabilities).toEqual({ operator: true, moderator: false, platformOps: false });
  });
  it('first sign-in of an unknown identity creates a plain user with no roles', async () => {
    const t = await devToken('brand-new-person', DEV_AUTH_SECRET);
    const res = await http().get('/v1/me').set('Authorization', `Bearer ${t}`).expect(200);
    expect(res.body.memberships).toEqual([]);
    const list = await http().get('/v1/operator/sites').set('Authorization', `Bearer ${t}`).expect(200);
    expect(list.body.items).toEqual([]);
  });
});

describe('AUTH-03 tenant isolation', () => {
  it('lists only sites in scope', async () => {
    const owner = await http().get('/v1/operator/sites').set(as('owner')).expect(200);
    const ids = owner.body.items.map((s: { id: string }) => s.id);
    expect(ids).toEqual(expect.arrayContaining([SEED.sites.A, SEED.sites.B, SEED.sites.C, SEED.sites.D, SEED.sites.E_DRAFT]));
    expect(ids).not.toContain(SEED.sites.F_OTHER_ORG);
    const mgr = await http().get('/v1/operator/sites').set(as('siteManager')).expect(200);
    expect(mgr.body.items.map((s: { id: string }) => s.id)).toEqual([SEED.sites.B]);
  });
  it('another org cannot see or edit, and gets 404 (no existence leak)', async () => {
    await http().get(`/v1/operator/sites/${SEED.sites.A}/draft`).set(as('otherOwner')).expect(404);
    await http().put(`/v1/operator/sites/${SEED.sites.A}/draft`).set(as('otherOwner')).send({ ...newSite(), baseVersion: 1 }).expect(404);
    await http().post('/v1/operator/sites').set(as('otherOwner')).send({ orgId: SEED.operatorOrg, draft: newSite() }).expect(403);
  });
  it('site manager edits only the assigned site', async () => {
    await http().get(`/v1/operator/sites/${SEED.sites.A}/draft`).set(as('siteManager')).expect(404);
    const b = await http().get(`/v1/operator/sites/${SEED.sites.B}/draft`).set(as('siteManager')).expect(200);
    expect(b.body).toMatchObject({ state: 'published', version: 1, canEdit: true });
    expect(b.body.draft.nameTh).toBe('ลานจอด ตัวอย่าง B');
  });
  it('integrator can read assigned site but not edit it', async () => {
    const a = await http().get(`/v1/operator/sites/${SEED.sites.A}/draft`).set(as('integrator')).expect(200);
    expect(a.body.canEdit).toBe(false);
    await http().put(`/v1/operator/sites/${SEED.sites.A}/draft`).set(as('integrator')).send({ ...a.body.draft, baseVersion: 1 }).expect(403);
  });
  it('operators cannot call moderation or ops endpoints', async () => {
    await http().get('/v1/admin/moderation').set(as('owner')).expect(403);
    await http().get('/v1/admin/audit').set(as('moderator')).expect(403);
  });
});

describe('catalog workflow: draft → submit → review', () => {
  let siteId: string;

  it('owner creates a new site as a private draft', async () => {
    const res = await http().post('/v1/operator/sites').set(as('owner')).send({ orgId: SEED.operatorOrg, draft: newSite() }).expect(201);
    expect(res.body).toMatchObject({ status: 'draft', version: 1, slug: 'sample-new-lot' });
    siteId = res.body.id;
    await http().get(`/v1/sites/${siteId}`).expect(404); // not public yet
    const d = await http().get(`/v1/operator/sites/${siteId}/draft`).set(as('owner')).expect(200);
    expect(d.body.draft.entrances[0].id).toMatch(/^[0-9a-f-]{36}$/); // stable id assigned on save
  });

  it('validates drafts with field-level messages', async () => {
    const res = await http().put(`/v1/operator/sites/${siteId}/draft`).set(as('owner'))
      .send({ ...newSite({ point: { lat: 48.8, lng: 2.3 } }), baseVersion: 1 }).expect(422);
    expect(res.body.message).toContain('point');
    const bad = await http().put(`/v1/operator/sites/${siteId}/draft`).set(as('owner'))
      .send({ ...newSite({ amenities: { sauna: 'yes' } }), baseVersion: 1 }).expect(422);
    expect(bad.body.message).toContain('amenities.sauna');
  });

  it('OPS-02: concurrent editors on the same version → second gets 409', async () => {
    const d = (await http().get(`/v1/operator/sites/${siteId}/draft`).set(as('owner')).expect(200)).body;
    await http().put(`/v1/operator/sites/${siteId}/draft`).set(as('owner')).send({ ...d.draft, nameTh: 'แก้ครั้งที่ 1', baseVersion: d.version }).expect(200);
    const stale = await http().put(`/v1/operator/sites/${siteId}/draft`).set(as('owner'))
      .send({ ...d.draft, nameTh: 'แก้ครั้งที่ 2', baseVersion: d.version }).expect(409);
    expect(stale.body.code).toBe('VERSION_CONFLICT');
  });

  it('submit checks completeness, then locks edits', async () => {
    const d = (await http().get(`/v1/operator/sites/${siteId}/draft`).set(as('owner'))).body;
    await http().put(`/v1/operator/sites/${siteId}/draft`).set(as('owner')).send({ ...d.draft, entrances: [], baseVersion: d.version }).expect(200);
    const incomplete = await http().post(`/v1/operator/sites/${siteId}/submit`).set(as('owner')).send({}).expect(422);
    expect(incomplete.body.details.problems[0]).toContain('entrance');
    const d2 = (await http().get(`/v1/operator/sites/${siteId}/draft`).set(as('owner'))).body;
    await http().put(`/v1/operator/sites/${siteId}/draft`).set(as('owner'))
      .send({ ...newSite(), nameTh: 'ลานจอด ตัวอย่าง ใหม่', baseVersion: d2.version }).expect(200);
    const sub = await http().post(`/v1/operator/sites/${siteId}/submit`).set(as('owner')).send({}).expect(201);
    expect(sub.body.status).toBe('submitted');
    const locked = await http().put(`/v1/operator/sites/${siteId}/draft`).set(as('owner')).send({ ...newSite(), baseVersion: sub.body.version }).expect(409);
    expect(locked.body.code).toBe('PENDING_REVIEW');
  });

  it('ADM-02: reject needs a reason, keeps it unpublished, and is audited', async () => {
    const q = await http().get('/v1/admin/moderation').set(as('moderator')).expect(200);
    const item = q.body.items.find((i: { siteId: string }) => i.siteId === siteId);
    expect(item).toMatchObject({ isNewSite: true, orgVerified: true });
    await http().post(`/v1/admin/site-versions/${item.id}/decision`).set(as('moderator')).send({ decision: 'reject' }).expect(422);
    await http().post(`/v1/admin/site-versions/${item.id}/decision`).set(as('moderator'))
      .send({ decision: 'reject', reason: 'ตำแหน่งทางเข้าไม่ตรงกับภาพถ่าย' }).expect(201);
    await http().get(`/v1/sites/${siteId}`).expect(404);
    const d = (await http().get(`/v1/operator/sites/${siteId}/draft`).set(as('owner'))).body;
    expect(d.lastRejection).toBe('ตำแหน่งทางเข้าไม่ตรงกับภาพถ่าย');
    const audit = await http().get('/v1/admin/audit').query({ targetId: siteId }).set(as('admin')).expect(200);
    expect(audit.body.items[0]).toMatchObject({ action: 'site.reject', reason: 'ตำแหน่งทางเข้าไม่ตรงกับภาพถ่าย' });
  });

  it('resubmit → approve publishes it to public discovery', async () => {
    const d = (await http().get(`/v1/operator/sites/${siteId}/draft`).set(as('owner'))).body;
    await http().put(`/v1/operator/sites/${siteId}/draft`).set(as('owner')).send({ ...d.draft, baseVersion: d.version }).expect(200);
    await http().post(`/v1/operator/sites/${siteId}/submit`).set(as('owner')).send({}).expect(201);
    const item = (await http().get('/v1/admin/moderation').set(as('moderator'))).body.items.find((i: { siteId: string }) => i.siteId === siteId);
    const review = await http().get(`/v1/admin/site-versions/${item.id}`).set(as('moderator')).expect(200);
    expect(review.body).toMatchObject({ live: null, problems: [] });
    await http().post(`/v1/admin/site-versions/${item.id}/decision`).set(as('moderator')).send({ decision: 'approve' }).expect(201);
    const pub = await http().get(`/v1/sites/${siteId}`).expect(200);
    expect(pub.body).toMatchObject({ name: 'ลานจอด ตัวอย่าง ใหม่', rateLabel: '25 บาท/ชม.', availability: { state: 'UNKNOWN', source: 'NONE' } });
    expect(pub.body.entrances).toHaveLength(1);
  });

  it('edits to a published site stay private until approved', async () => {
    const d = (await http().get(`/v1/operator/sites/${SEED.sites.B}/draft`).set(as('siteManager')).expect(200)).body;
    await http().put(`/v1/operator/sites/${SEED.sites.B}/draft`).set(as('siteManager'))
      .send({ ...d.draft, rates: [{ vehicleType: 'car', labelTh: 'รถยนต์', baseAmountSatang: 4000, unit: 'hour' }], baseVersion: d.version }).expect(200);
    expect((await http().get(`/v1/sites/${SEED.sites.B}`)).body.rateLabel).toBe('30 บาท/ชม.');
    await http().post(`/v1/operator/sites/${SEED.sites.B}/submit`).set(as('siteManager')).send({}).expect(201);
    const item = (await http().get('/v1/admin/moderation').set(as('moderator'))).body.items.find((i: { siteId: string }) => i.siteId === SEED.sites.B);
    const review = (await http().get(`/v1/admin/site-versions/${item.id}`).set(as('moderator'))).body;
    expect(review.live.rates[0].baseAmountSatang).toBe(3000);
    expect(review.draft.rates[0].baseAmountSatang).toBe(4000);
    await http().post(`/v1/admin/site-versions/${item.id}/decision`).set(as('moderator')).send({ decision: 'approve' }).expect(201);
    expect((await http().get(`/v1/sites/${SEED.sites.B}`)).body.rateLabel).toBe('40 บาท/ชม.');
    // Live availability survives a catalog edit.
    expect((await http().get(`/v1/sites/${SEED.sites.B}/availability`)).body.count).toBe(3);
  });
});

describe('claims (OPS-01)', () => {
  it('a pending org cannot publish; approval makes the requester owner', async () => {
    const t = await devToken('new-operator', DEV_AUTH_SECRET);
    const auth = { Authorization: `Bearer ${t}` };
    const claim = await http().post('/v1/operator/claims').set(auth)
      .send({ organizationName: 'บริษัท ตัวอย่าง จำกัด', evidenceNote: 'หนังสือรับรองบริษัท (ตัวอย่าง)' }).expect(201);
    const me1 = (await http().get('/v1/me').set(auth)).body;
    expect(me1.capabilities.operator).toBe(false); // no authority while pending
    await http().post('/v1/operator/sites').set(auth).send({ orgId: claim.body.orgId, draft: newSite() }).expect(403);
    await http().post(`/v1/admin/claims/${claim.body.id}/decision`).set(as('owner')).send({ decision: 'approve' }).expect(403);
    await http().post(`/v1/admin/claims/${claim.body.id}/decision`).set(as('moderator')).send({ decision: 'approve' }).expect(201);
    const me2 = (await http().get('/v1/me').set(auth)).body;
    expect(me2.memberships).toEqual([expect.objectContaining({ orgId: claim.body.orgId, role: 'owner', orgStatus: 'verified' })]);
    await http().post('/v1/operator/sites').set(auth).send({ orgId: claim.body.orgId, draft: newSite({ nameEn: 'Claimed Lot' }) }).expect(201);
  });
});

describe('integrations & mappings', () => {
  it('operator registers an integration and proposes a mapping; only ops can enable / authorize', async () => {
    const i = await http().post('/v1/operator/integrations').set(as('owner'))
      .send({ orgId: SEED.operatorOrg, name: 'PSS GO (pilot)', kind: 'pss_go' }).expect(201);
    expect(i.body.status).toBe('pending');
    await http().post(`/v1/operator/integrations/${i.body.id}/mappings`).set(as('siteManager'))
      .send({ externalStreamId: 'pss:d:all', siteId: SEED.sites.D }).expect(404); // not an integrations role
    await http().post(`/v1/operator/integrations/${i.body.id}/mappings`).set(as('otherOwner'))
      .send({ externalStreamId: 'pss:d:all', siteId: SEED.sites.D }).expect(404);
    await http().post(`/v1/operator/integrations/${i.body.id}/mappings`).set(as('owner'))
      .send({ externalStreamId: 'pss:f:all', siteId: SEED.sites.F_OTHER_ORG }).expect(422); // other org's site
    const m = await http().post(`/v1/operator/integrations/${i.body.id}/mappings`).set(as('owner'))
      .send({ externalStreamId: 'pss:d:all', siteId: SEED.sites.D, freshnessSeconds: 60 }).expect(201);

    await http().post(`/v1/admin/mappings/${m.body.id}/authority`).set(as('owner')).send({ authoritative: true, reason: 'x' }).expect(403);
    await http().post(`/v1/admin/integrations/${i.body.id}/enable`).set(as('ops')).send({ enabled: true, reason: 'pilot' }).expect(422);
    await http().post(`/v1/admin/integrations/${i.body.id}/enable`).set(as('ops'))
      .send({ enabled: true, credentialRef: 'vault:jod/pss/pilot', reason: 'pilot verified' }).expect(201);
    await http().post(`/v1/admin/mappings/${m.body.id}/authority`).set(as('ops')).send({ authoritative: true, reason: 'pilot sign-off' }).expect(201);

    const list = await http().get('/v1/operator/integrations').set(as('owner')).expect(200);
    const created = list.body.items.find((x: { id: string }) => x.id === i.body.id);
    expect(created).toMatchObject({ enabled: true, hasCredential: true, mappings: [expect.objectContaining({ authoritative: true, siteName: 'ลานจอด ตัวอย่าง D' })] });
    expect(JSON.stringify(list.body)).not.toContain('vault:'); // credential reference never leaves the server
    const all = await http().get('/v1/admin/integrations').set(as('ops')).expect(200);
    expect(all.body.items.map((x: { id: string }) => x.id)).toContain(i.body.id);
    const other = await http().get('/v1/operator/integrations').set(as('otherOwner')).expect(200);
    expect(other.body.items.map((x: { id: string }) => x.id)).not.toContain(i.body.id);
  });

  it('a second authoritative stream for the same scope is a 409', async () => {
    const i = await http().post('/v1/operator/integrations').set(as('owner')).send({ orgId: SEED.operatorOrg, name: 'Dup', kind: 'third_party' }).expect(201);
    const m = await http().post(`/v1/operator/integrations/${i.body.id}/mappings`).set(as('owner'))
      .send({ externalStreamId: 'dup:b', siteId: SEED.sites.B }).expect(201);
    const res = await http().post(`/v1/admin/mappings/${m.body.id}/authority`).set(as('ops')).send({ authoritative: true, reason: 'test' }).expect(409);
    expect(res.body.code).toBe('AUTHORITY_CONFLICT');
  });
});
