import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { canWriteOrg, operatorOrgIds, Principal, Role } from '../auth/access';
import { ApiError } from '../common/api-error';
import { audit } from '../common/audit';
import { Clock } from '../common/clock';
import { Db } from '../db/db.service';
import { body, forbidden, text, uuid } from './input';

/** Roles an organization may hand out (RBAC.md: "org RW (no platform roles)"). */
export const ASSIGNABLE_ROLES = ['owner', 'org_admin', 'site_manager', 'integration_engineer', 'analyst'] as const;
type OrgRole = (typeof ASSIGNABLE_ROLES)[number];
/** Only an owner may grant, change or revoke these. */
const PRIVILEGED: Role[] = ['owner', 'org_admin'];
/** Roles scoped to assigned sites. */
const SITE_SCOPED: Role[] = ['site_manager', 'integration_engineer'];
const INVITE_TTL_MS = 7 * 24 * 3600 * 1000;
const MAX_OPEN_INVITES = 50;
const MAX_SITES = 500;

const hashToken = (t: string) => createHash('sha256').update(t, 'utf8').digest();

function roleOf(v: unknown): OrgRole {
  if (typeof v !== 'string') throw ApiError.unprocessable('INVALID_INPUT', 'role is required');
  if (!(ASSIGNABLE_ROLES as readonly string[]).includes(v)) {
    throw new ApiError(403, 'ROLE_NOT_ALLOWED', 'This role cannot be assigned by an organization');
  }
  return v as OrgRole;
}

function siteIdsOf(v: unknown): string[] | undefined {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length > MAX_SITES) throw ApiError.unprocessable('INVALID_INPUT', `siteIds must be a list of up to ${MAX_SITES} ids`);
  return [...new Set(v.map((x, i) => uuid(x, `siteIds[${i}]`)))];
}

/** O08 team: members, role/site assignment, revoke, single-use invitation links. */
@Injectable()
export class TeamService {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
  ) {}

  private isOwner(p: Principal, orgId: string) {
    return p.memberships.some((m) => m.orgId === orgId && m.role === 'owner' && m.orgKind === 'operator' && m.orgStatus === 'verified');
  }

  /** 404 for orgs the caller has nothing to do with (non-enumeration), 403 for members without org write. */
  private manage(p: Principal, orgId: string) {
    uuid(orgId, 'orgId');
    if (canWriteOrg(p, orgId)) return orgId.toLowerCase();
    if (operatorOrgIds(p).includes(orgId.toLowerCase())) forbidden('Only owners and organization admins manage the team');
    throw ApiError.notFound('Organization not found');
  }

  private guardPrivileged(p: Principal, orgId: string, ...roles: Role[]) {
    if (roles.some((r) => PRIVILEGED.includes(r)) && !this.isOwner(p, orgId)) {
      forbidden('Only an owner can grant, change or revoke owner and admin roles');
    }
  }

  /** Site ids for a role: required (≥1) for site managers, optional for integrators, none otherwise; all must belong to the org. */
  private async validSites(c: PoolClient, orgId: string, role: Role, siteIds: string[] | undefined): Promise<string[]> {
    if (!SITE_SCOPED.includes(role)) {
      if (siteIds && siteIds.length) throw ApiError.unprocessable('INVALID_INPUT', `${role} is organization-wide and takes no siteIds`);
      return [];
    }
    const ids = siteIds ?? [];
    if (role === 'site_manager' && ids.length === 0) throw ApiError.unprocessable('INVALID_INPUT', 'A site manager needs at least one site');
    if (ids.length) {
      const ok = await c.query(`SELECT id FROM sites WHERE org_id = $1 AND id = ANY($2::uuid[]) AND lifecycle NOT IN ('merged','archived')`, [orgId, ids]);
      if (ok.rowCount !== ids.length) throw ApiError.unprocessable('INVALID_SITES', 'Every site must belong to this organization');
    }
    return ids;
  }

  private async activeOwners(c: PoolClient, orgId: string) {
    const r = await c.query<{ n: string }>(`SELECT count(*) AS n FROM org_members WHERE org_id = $1 AND role = 'owner' AND status = 'active'`, [orgId]);
    return Number(r.rows[0]!.n);
  }

  // ---------- Read ----------
  async team(p: Principal, rawOrgId: string) {
    const orgId = this.manage(p, rawOrgId);
    const [org] = await this.db.query<{ id: string; name: string }>(`SELECT id, name FROM organizations WHERE id = $1`, [orgId]);
    if (!org) throw ApiError.notFound('Organization not found');
    const members = await this.db.query<{ id: string; user_id: string; display_name: string | null; role: Role; created_at: Date; site_ids: string[] }>(
      `SELECT m.id, m.user_id, u.display_name, m.role, m.created_at,
              COALESCE(array_agg(ms.site_id) FILTER (WHERE ms.site_id IS NOT NULL), '{}') AS site_ids
         FROM org_members m JOIN users u ON u.id = m.user_id LEFT JOIN member_sites ms ON ms.member_id = m.id
        WHERE m.org_id = $1 AND m.status = 'active'
        GROUP BY m.id, u.display_name ORDER BY array_position(ARRAY['owner','org_admin','site_manager','integration_engineer','analyst'], m.role), u.display_name`,
      [orgId],
    );
    const invites = await this.db.query<{ id: string; role: Role; site_ids: string[]; label: string | null; created_at: Date; expires_at: Date }>(
      `SELECT id, role, site_ids, label, created_at, expires_at FROM org_invitations
        WHERE org_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > $2 ORDER BY created_at DESC`,
      [orgId, this.clock.now()],
    );
    const owner = this.isOwner(p, orgId);
    return {
      org: { id: org.id, name: org.name },
      canManagePrivileged: owner,
      assignableRoles: owner ? ASSIGNABLE_ROLES : ASSIGNABLE_ROLES.filter((r) => !PRIVILEGED.includes(r)),
      members: members.map((m) => ({
        id: m.id, userId: m.user_id, displayName: m.display_name, role: m.role, siteIds: m.site_ids, since: m.created_at,
        isSelf: m.user_id === p.userId,
        canChange: m.user_id !== p.userId && (owner || !PRIVILEGED.includes(m.role)),
      })),
      invitations: invites.map((i) => ({ id: i.id, role: i.role, siteIds: i.site_ids, label: i.label, createdAt: i.created_at, expiresAt: i.expires_at })),
    };
  }

  // ---------- Invitations ----------
  async invite(p: Principal, rawOrgId: string, raw: unknown) {
    const orgId = this.manage(p, rawOrgId);
    const b = body(raw);
    const role = roleOf(b.role);
    this.guardPrivileged(p, orgId, role);
    const label = text(b.label, 'label', 120, false);
    const requested = siteIdsOf(b.siteIds);
    return this.db.tx(async (c) => {
      const siteIds = await this.validSites(c, orgId, role, requested);
      const now = this.clock.now();
      const open = await c.query<{ n: string }>(
        `SELECT count(*) AS n FROM org_invitations WHERE org_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > $2`, [orgId, now]);
      if (Number(open.rows[0]!.n) >= MAX_OPEN_INVITES) throw ApiError.conflict('TOO_MANY_INVITATIONS', 'Too many open invitations; revoke some first');
      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);
      const r = await c.query<{ id: string }>(
        `INSERT INTO org_invitations (org_id, role, site_ids, label, token_hash, created_by, created_at, expires_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [orgId, role, siteIds, label, hashToken(token), p.userId, now, expiresAt],
      );
      // The label may name a person: keep it out of the audit metadata.
      const id = r.rows[0]!.id;
      await audit(c, { orgId, actorId: p.userId, action: 'member.invite', targetType: 'invitation', targetId: id, metadata: { role, siteCount: siteIds.length } });
      // The token is returned exactly once; only its hash is stored.
      return { id, token, role, siteIds, expiresAt };
    });
  }

  async revokeInvitation(p: Principal, rawOrgId: string, invitationId: string) {
    const orgId = this.manage(p, rawOrgId);
    uuid(invitationId, 'invitationId');
    return this.db.tx(async (c) => {
      const inv = (await c.query(`SELECT id, role, accepted_at, revoked_at FROM org_invitations WHERE id = $1 AND org_id = $2 FOR UPDATE`, [invitationId, orgId])).rows[0];
      if (!inv) throw ApiError.notFound('Invitation not found');
      this.guardPrivileged(p, orgId, inv.role);
      if (inv.accepted_at || inv.revoked_at) throw ApiError.conflict('INVITATION_CLOSED', 'Invitation was already used or revoked');
      await c.query(`UPDATE org_invitations SET revoked_at = $2 WHERE id = $1`, [invitationId, this.clock.now()]);
      await audit(c, { orgId, actorId: p.userId, action: 'member.invite_revoke', targetType: 'invitation', targetId: invitationId });
      return { id: invitationId, status: 'revoked' };
    });
  }

  private tokenOf(raw: unknown) {
    const t = body(raw).token;
    if (typeof t !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(t)) throw ApiError.notFound('Invitation not found');
    return t;
  }

  private status(inv: { accepted_at: Date | null; revoked_at: Date | null; expires_at: Date }) {
    if (inv.accepted_at) return 'used';
    if (inv.revoked_at) return 'revoked';
    if (inv.expires_at <= this.clock.now()) return 'expired';
    return 'open';
  }

  /** What a link grants, for the accept page. Any signed-in user holding the token may look. */
  async previewInvitation(_p: Principal, raw: unknown) {
    const [inv] = await this.db.query<{ org_name: string; role: Role; site_ids: string[]; expires_at: Date; accepted_at: Date | null; revoked_at: Date | null; org_status: string }>(
      `SELECT o.name AS org_name, o.status AS org_status, i.role, i.site_ids, i.expires_at, i.accepted_at, i.revoked_at
         FROM org_invitations i JOIN organizations o ON o.id = i.org_id WHERE i.token_hash = $1`,
      [hashToken(this.tokenOf(raw))],
    );
    if (!inv) throw ApiError.notFound('Invitation not found');
    const sites = inv.site_ids.length
      ? await this.db.query<{ name_th: string }>(`SELECT name_th FROM sites WHERE id = ANY($1::uuid[]) ORDER BY name_th`, [inv.site_ids])
      : [];
    return { orgName: inv.org_name, role: inv.role, siteNames: sites.map((s) => s.name_th), expiresAt: inv.expires_at, status: this.status(inv) };
  }

  async acceptInvitation(p: Principal, raw: unknown) {
    const hash = hashToken(this.tokenOf(raw));
    return this.db.tx(async (c) => {
      const inv = (await c.query(
        `SELECT i.*, o.status AS org_status FROM org_invitations i JOIN organizations o ON o.id = i.org_id WHERE i.token_hash = $1 FOR UPDATE OF i`, [hash])).rows[0];
      if (!inv) throw ApiError.notFound('Invitation not found');
      const st = this.status(inv);
      if (st !== 'open') throw ApiError.conflict(`INVITATION_${st.toUpperCase()}`, `Invitation is ${st}`);
      if (inv.org_status !== 'verified') throw ApiError.conflict('ORG_NOT_ACTIVE', 'Organization is not active');
      const existing = (await c.query(`SELECT id, status FROM org_members WHERE org_id = $1 AND user_id = $2 AND role = $3`, [inv.org_id, p.userId, inv.role])).rows[0];
      if (existing?.status === 'active') throw ApiError.conflict('ALREADY_MEMBER', 'You already have this role in the organization');
      const now = this.clock.now();
      const m = await c.query<{ id: string }>(
        `INSERT INTO org_members (org_id, user_id, role, status, created_at) VALUES ($1,$2,$3,'active',$4)
         ON CONFLICT (org_id, user_id, role) DO UPDATE SET status = 'active', revoked_at = NULL, created_at = $4 RETURNING id`,
        [inv.org_id, p.userId, inv.role, now],
      );
      const memberId = m.rows[0]!.id;
      await c.query(`DELETE FROM member_sites WHERE member_id = $1`, [memberId]);
      // Sites can have been archived/merged since the invite was made; grant only those still in the org.
      await c.query(
        `INSERT INTO member_sites (member_id, site_id) SELECT $1, id FROM sites WHERE org_id = $2 AND id = ANY($3::uuid[]) AND lifecycle NOT IN ('merged','archived')`,
        [memberId, inv.org_id, inv.site_ids],
      );
      await c.query(`UPDATE org_invitations SET accepted_by = $2, accepted_at = $3 WHERE id = $1`, [inv.id, p.userId, now]);
      await audit(c, { orgId: inv.org_id, actorId: p.userId, action: 'member.join', targetType: 'member', targetId: memberId, metadata: { invitationId: inv.id, role: inv.role } });
      return { orgId: inv.org_id, memberId, role: inv.role };
    });
  }

  // ---------- Members ----------
  private async lockMember(c: PoolClient, orgId: string, memberId: string) {
    uuid(memberId, 'memberId');
    const m = (await c.query<{ id: string; user_id: string; role: Role }>(
      `SELECT id, user_id, role FROM org_members WHERE id = $1 AND org_id = $2 AND status = 'active' FOR UPDATE`, [memberId, orgId])).rows[0];
    if (!m) throw ApiError.notFound('Member not found');
    return m;
  }

  async updateMember(p: Principal, rawOrgId: string, memberId: string, raw: unknown) {
    const orgId = this.manage(p, rawOrgId);
    const b = body(raw);
    const newRole = b.role === undefined ? undefined : roleOf(b.role);
    const requested = siteIdsOf(b.siteIds);
    if (newRole === undefined && requested === undefined) throw ApiError.unprocessable('INVALID_INPUT', 'Nothing to change');
    return this.db.tx(async (c) => {
      // Serialize team changes per org so the last-owner check cannot race.
      await c.query(`SELECT id FROM organizations WHERE id = $1 FOR UPDATE`, [orgId]);
      const m = await this.lockMember(c, orgId, memberId);
      if (m.user_id === p.userId) throw new ApiError(403, 'CANNOT_CHANGE_SELF', 'Ask another owner or admin to change your own role');
      const role = newRole ?? m.role;
      this.guardPrivileged(p, orgId, m.role, role);
      if (m.role === 'owner' && role !== 'owner' && (await this.activeOwners(c, orgId)) <= 1) {
        throw ApiError.conflict('LAST_OWNER', 'An organization needs at least one owner');
      }
      const current = (await c.query<{ site_id: string }>(`SELECT site_id FROM member_sites WHERE member_id = $1`, [m.id])).rows.map((r) => r.site_id);
      const siteIds = await this.validSites(c, orgId, role, requested ?? (SITE_SCOPED.includes(role) ? current : undefined));
      if (role !== m.role) {
        const dup = (await c.query(`SELECT id, status FROM org_members WHERE org_id = $1 AND user_id = $2 AND role = $3`, [orgId, m.user_id, role])).rows[0];
        if (dup?.status === 'active') throw ApiError.conflict('DUPLICATE_ROLE', 'This person already has that role');
        if (dup) {
          // A revoked row with the target role would block the unique key; its history lives in audit_log.
          await c.query(`DELETE FROM member_sites WHERE member_id = $1`, [dup.id]);
          await c.query(`DELETE FROM org_members WHERE id = $1`, [dup.id]);
        }
        await c.query(`UPDATE org_members SET role = $2 WHERE id = $1`, [m.id, role]);
      }
      await c.query(`DELETE FROM member_sites WHERE member_id = $1`, [m.id]);
      if (siteIds.length) await c.query(`INSERT INTO member_sites (member_id, site_id) SELECT $1, unnest($2::uuid[])`, [m.id, siteIds]);
      await audit(c, { orgId, actorId: p.userId, action: 'member.update', targetType: 'member', targetId: m.id,
        metadata: { fromRole: m.role, toRole: role, siteCount: siteIds.length } });
      return { id: m.id, role, siteIds };
    });
  }

  async revokeMember(p: Principal, rawOrgId: string, memberId: string, raw: unknown) {
    const orgId = this.manage(p, rawOrgId);
    const reason = text(body(raw).reason, 'reason', 500, false);
    return this.db.tx(async (c) => {
      await c.query(`SELECT id FROM organizations WHERE id = $1 FOR UPDATE`, [orgId]);
      const m = await this.lockMember(c, orgId, memberId);
      if (m.user_id === p.userId) throw new ApiError(403, 'CANNOT_CHANGE_SELF', 'Ask another owner or admin to remove you');
      this.guardPrivileged(p, orgId, m.role);
      if (m.role === 'owner' && (await this.activeOwners(c, orgId)) <= 1) throw ApiError.conflict('LAST_OWNER', 'An organization needs at least one owner');
      // Access is resolved per request from active rows, so this takes effect on the member's next call.
      await c.query(`UPDATE org_members SET status = 'revoked', revoked_at = $2 WHERE id = $1`, [m.id, this.clock.now()]);
      await audit(c, { orgId, actorId: p.userId, action: 'member.revoke', targetType: 'member', targetId: m.id, reason, metadata: { role: m.role } });
      return { id: m.id, status: 'revoked' };
    });
  }
}
