import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { devToken } from '../../scripts/dev-token';
import { SEED } from '../../scripts/seed';
import { DEV_AUTH_SECRET, FakeClock, setup } from './harness';

// O08 team management: invitations, role/site assignment, revoke (RBAC.md "Manage own org membership").
let app: Awaited<ReturnType<typeof setup>>['app'];
let clock: FakeClock;
const U = SEED.users;
const ORG = SEED.operatorOrg;
const tokens: Record<string, string> = {};
const http = () => request(app.getHttpServer());
const as = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });
const team = (who: string, org = ORG) => http().get(`/v1/operator/orgs/${org}/team`).set(as(who));
const invite = (who: string, b: object, org = ORG) => http().post(`/v1/operator/orgs/${org}/invitations`).set(as(who)).send(b);
const accept = (who: string, token: string) => http().post('/v1/operator/invitations/accept').set(as(who)).send({ token });
const patch = (who: string, memberId: string, b: object) => http().patch(`/v1/operator/orgs/${ORG}/members/${memberId}`).set(as(who)).send(b);
const revoke = (who: string, memberId: string, b: object = {}) =>
  http().post(`/v1/operator/orgs/${ORG}/members/${memberId}/revoke`).set(as(who)).send(b);
const memberOf = async (userId: string, role?: string) =>
  ((await team('owner').expect(200)).body.members as { id: string; userId: string; role: string; siteIds: string[] }[])
    .find((m) => m.userId === userId && (!role || m.role === role))!;
/** Signs in a brand-new person (no memberships) and returns their user id. */
const newPerson = async (key: string) => {
  tokens[key] = await devToken(`person-${key}`, DEV_AUTH_SECRET, 3600, key);
  return (await http().get('/v1/me').set(as(key)).expect(200)).body.id as string;
};

beforeAll(async () => {
  const s = await setup();
  app = s.app;
  clock = s.clock;
  for (const [k, u] of Object.entries(U)) tokens[k] = await devToken(u.sub, DEV_AUTH_SECRET, 365 * 24 * 3600);
});
afterAll(async () => app?.close());

describe('O08 team — read access', () => {
  it('owner sees members with roles and assigned sites', async () => {
    const res = await team('owner').expect(200);
    expect(res.body.org).toEqual({ id: ORG, name: expect.any(String) });
    expect(res.body.canManagePrivileged).toBe(true);
    expect(res.body.members).toEqual(expect.arrayContaining([
      expect.objectContaining({ userId: U.owner.id, role: 'owner', isSelf: true, canChange: false }),
      expect.objectContaining({ userId: U.siteManager.id, role: 'site_manager', siteIds: [SEED.sites.B], canChange: true }),
      expect.objectContaining({ userId: U.integrator.id, role: 'integration_engineer', siteIds: [SEED.sites.A] }),
    ]));
    expect(res.body.invitations).toEqual([]);
  });
  it('members without org write get 403; outsiders and platform staff get 404', async () => {
    await team('siteManager').expect(403);
    await team('integrator').expect(403);
    await team('otherOwner').expect(404);
    await team('moderator').expect(404);
    await team('admin').expect(404);
    await team('owner', SEED.otherOrg).expect(404);
    await team('owner', 'not-a-uuid').expect(422);
  });
});

describe('O08 team — invitations', () => {
  it('invite → preview → accept grants exactly the invited role and sites', async () => {
    const inv = await invite('owner', { role: 'site_manager', siteIds: [SEED.sites.A], label: 'คุณสมชาย ลาน A' }).expect(201);
    expect(inv.body).toEqual({ id: expect.any(String), token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), role: 'site_manager',
      siteIds: [SEED.sites.A], expiresAt: expect.any(String) });
    // The token is shown once: the team listing never carries it.
    const listed = await team('owner').expect(200);
    expect(listed.body.invitations).toEqual([expect.objectContaining({ id: inv.body.id, label: 'คุณสมชาย ลาน A', role: 'site_manager' })]);
    expect(JSON.stringify(listed.body)).not.toContain(inv.body.token);

    const somchai = await newPerson('somchai');
    const pv = await http().post('/v1/operator/invitations/preview').set(as('somchai')).send({ token: inv.body.token }).expect(200);
    expect(pv.body).toEqual({ orgName: expect.any(String), role: 'site_manager', siteNames: [expect.stringContaining('A')], expiresAt: expect.any(String), status: 'open' });

    await accept('somchai', inv.body.token).expect(201);
    const me = await http().get('/v1/me').set(as('somchai')).expect(200);
    expect(me.body.memberships).toEqual([expect.objectContaining({ orgId: ORG, role: 'site_manager', siteIds: [SEED.sites.A] })]);
    await http().get(`/v1/operator/sites/${SEED.sites.A}/draft`).set(as('somchai')).expect(200);
    await http().get(`/v1/operator/sites/${SEED.sites.B}/draft`).set(as('somchai')).expect(404);
    expect((await memberOf(somchai)).role).toBe('site_manager');
    // Single use; and it no longer shows as pending.
    await accept('somchai', inv.body.token).expect(409).expect((r) => expect(r.body.code).toBe('INVITATION_USED'));
    expect((await team('owner')).body.invitations).toEqual([]);
  });

  it('platform roles can never be granted by an organization', async () => {
    for (const role of ['platform_admin', 'platform_ops', 'moderator', 'support', 'finance']) {
      await invite('owner', { role }).expect(403).expect((r) => expect(r.body.code).toBe('ROLE_NOT_ALLOWED'));
    }
    const sm = await memberOf(U.siteManager.id);
    await patch('owner', sm.id, { role: 'platform_admin' }).expect(403).expect((r) => expect(r.body.code).toBe('ROLE_NOT_ALLOWED'));
  });

  it('validates site scope per role', async () => {
    await invite('owner', { role: 'site_manager' }).expect(422);
    await invite('owner', { role: 'site_manager', siteIds: [SEED.sites.F_OTHER_ORG] }).expect(422).expect((r) => expect(r.body.code).toBe('INVALID_SITES'));
    await invite('owner', { role: 'analyst', siteIds: [SEED.sites.A] }).expect(422);
    await invite('owner', { role: 'integration_engineer' }).expect(201); // org-wide integrator is fine
    await invite('owner', { role: 'site_manager', siteIds: ['nope'] }).expect(422);
  });

  it('unknown, malformed and revoked tokens are refused; an existing role is not consumed', async () => {
    await newPerson('stranger');
    await accept('stranger', 'x'.repeat(43)).expect(404);
    await accept('stranger', 'short').expect(404);
    await http().post('/v1/operator/invitations/preview').set(as('stranger')).send({}).expect(404);

    const inv = await invite('owner', { role: 'analyst' }).expect(201);
    await http().post(`/v1/operator/orgs/${ORG}/invitations/${inv.body.id}/revoke`).set(as('owner')).expect(200);
    await accept('stranger', inv.body.token).expect(409).expect((r) => expect(r.body.code).toBe('INVITATION_REVOKED'));

    const dup = await invite('owner', { role: 'integration_engineer', siteIds: [SEED.sites.A] }).expect(201);
    await accept('integrator', dup.body.token).expect(409).expect((r) => expect(r.body.code).toBe('ALREADY_MEMBER'));
    await accept('stranger', dup.body.token).expect(201); // still usable by someone else
  });
});

describe('O08 team — org admin limits and changes', () => {
  let adminMemberId: string;
  it('an org admin manages the team but not owners or admins', async () => {
    const inv = await invite('owner', { role: 'org_admin', label: 'ผู้ดูแลองค์กร' }).expect(201);
    const adminUser = await newPerson('orgadmin');
    await accept('orgadmin', inv.body.token).expect(201);
    adminMemberId = (await memberOf(adminUser, 'org_admin')).id;

    const t = await team('orgadmin').expect(200);
    expect(t.body.canManagePrivileged).toBe(false);
    expect(t.body.assignableRoles).toEqual(['site_manager', 'integration_engineer', 'analyst']);
    expect(t.body.members.find((m: { role: string }) => m.role === 'owner').canChange).toBe(false);

    await invite('orgadmin', { role: 'owner' }).expect(403);
    await invite('orgadmin', { role: 'org_admin' }).expect(403);
    await invite('orgadmin', { role: 'site_manager', siteIds: [SEED.sites.B] }).expect(201);

    const owner = await memberOf(U.owner.id);
    await patch('orgadmin', owner.id, { role: 'site_manager', siteIds: [SEED.sites.A] }).expect(403);
    await revoke('orgadmin', owner.id).expect(403);
    const sm = await memberOf(U.siteManager.id);
    await patch('orgadmin', sm.id, { role: 'org_admin' }).expect(403); // promotion to admin is owner-only
    await patch('orgadmin', adminMemberId, { role: 'site_manager', siteIds: [SEED.sites.A] })
      .expect(403).expect((r) => expect(r.body.code).toBe('CANNOT_CHANGE_SELF'));
    // An owner-role invitation can only be revoked by an owner.
    const ownerInv = await invite('owner', { role: 'owner' }).expect(201);
    await http().post(`/v1/operator/orgs/${ORG}/invitations/${ownerInv.body.id}/revoke`).set(as('orgadmin')).expect(403);
  });

  it('reassigning sites takes effect on the next request', async () => {
    const sm = await memberOf(U.siteManager.id);
    await http().get(`/v1/operator/sites/${SEED.sites.D}/draft`).set(as('siteManager')).expect(404);
    const r = await patch('orgadmin', sm.id, { siteIds: [SEED.sites.D] }).expect(200);
    expect(r.body).toEqual({ id: sm.id, role: 'site_manager', siteIds: [SEED.sites.D] });
    await http().get(`/v1/operator/sites/${SEED.sites.D}/draft`).set(as('siteManager')).expect(200);
    await http().get(`/v1/operator/sites/${SEED.sites.B}/draft`).set(as('siteManager')).expect(404);
    await patch('orgadmin', sm.id, { siteIds: [] }).expect(422); // a site manager needs a site
    await patch('orgadmin', sm.id, { siteIds: [SEED.sites.F_OTHER_ORG] }).expect(422);
  });

  it('changing role clears or keeps site scope as the role requires', async () => {
    const integ = await memberOf(U.integrator.id);
    const r = await patch('owner', integ.id, { role: 'analyst' }).expect(200);
    expect(r.body).toEqual({ id: integ.id, role: 'analyst', siteIds: [] });
    await http().get('/v1/operator/integrations').set(as('integrator')).expect(200)
      .expect((x) => expect(x.body.items.every((i: { canManage: boolean }) => !i.canManage)).toBe(true));
  });

  it('revoking a member cuts access immediately; re-inviting restores it', async () => {
    const sm = await memberOf(U.siteManager.id);
    await revoke('owner', sm.id, { reason: 'ย้ายงาน' }).expect(200);
    const me = await http().get('/v1/me').set(as('siteManager')).expect(200);
    expect(me.body.memberships).toEqual([]);
    await http().get(`/v1/operator/sites/${SEED.sites.D}/draft`).set(as('siteManager')).expect(404);
    await revoke('owner', sm.id).expect(404); // already gone
    const inv = await invite('owner', { role: 'site_manager', siteIds: [SEED.sites.B] }).expect(201);
    await accept('siteManager', inv.body.token).expect(201);
    const back = await http().get('/v1/me').set(as('siteManager')).expect(200);
    expect(back.body.memberships).toEqual([expect.objectContaining({ role: 'site_manager', siteIds: [SEED.sites.B] })]);
  });

  it('owners cannot change themselves; a second owner can demote the first', async () => {
    const me = await memberOf(U.owner.id);
    await revoke('owner', me.id).expect(403).expect((r) => expect(r.body.code).toBe('CANNOT_CHANGE_SELF'));
    const inv = await invite('owner', { role: 'owner' }).expect(201);
    await newPerson('owner2');
    await accept('owner2', inv.body.token).expect(201);
    await patch('owner2', me.id, { role: 'org_admin' }).expect(200);
    expect((await team('owner').expect(200)).body.canManagePrivileged).toBe(false);
    await patch('owner2', me.id, { role: 'owner' }).expect(200);
  });

  it('team changes are audited without the invitation label', async () => {
    const res = await http().get('/v1/admin/audit').set(as('admin')).expect(200);
    const actions = (res.body.items as { action: string; metadata: unknown }[]).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['member.invite', 'member.join', 'member.update', 'member.revoke', 'member.invite_revoke']));
    expect(JSON.stringify(res.body)).not.toContain('คุณสมชาย');
  });
});

describe('O08 team — expiry', () => {
  it('links expire after 7 days', async () => {
    const inv = await invite('owner', { role: 'analyst' }).expect(201);
    clock.advance(7 * 24 * 3600 * 1000 + 1000);
    await newPerson('late');
    const pv = await http().post('/v1/operator/invitations/preview').set(as('late')).send({ token: inv.body.token }).expect(200);
    expect(pv.body.status).toBe('expired');
    await accept('late', inv.body.token).expect(409).expect((r) => expect(r.body.code).toBe('INVITATION_EXPIRED'));
    expect((await team('owner')).body.invitations.find((i: { id: string }) => i.id === inv.body.id)).toBeUndefined();
  });
});
