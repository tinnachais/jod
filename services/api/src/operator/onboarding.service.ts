import { Injectable } from '@nestjs/common';
import { canManageIntegrations, canReadOrg, canReadSite, isModerator, isPlatformOps, operatorOrgIds, Principal } from '../auth/access';
import { ApiError } from '../common/api-error';
import { audit } from '../common/audit';
import { Clock } from '../common/clock';
import { Db } from '../db/db.service';
import { applyProjection, projectionToDraft } from './projection';
import { SiteDraft, submitProblems } from './site-draft';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STREAM_RE = /^[A-Za-z0-9._:-]{1,128}$/;
const INTEGRATION_KINDS = ['pss_go', 'pss_go_x', 'pss_go_s', 'third_party', 'manual'] as const;

function text(v: unknown, field: string, max: number, required = true): string | null {
  if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) {
    if (required) throw ApiError.unprocessable('INVALID_INPUT', `${field} is required`);
    return null;
  }
  if (typeof v !== 'string' || v.length > max) throw ApiError.unprocessable('INVALID_INPUT', `${field} must be text up to ${max} characters`);
  return v.trim();
}
function uuid(v: unknown, field: string): string {
  if (typeof v !== 'string' || !UUID_RE.test(v)) throw ApiError.unprocessable('INVALID_INPUT', `${field} must be an id`);
  return v.toLowerCase();
}
function body(b: unknown): Record<string, unknown> {
  return typeof b === 'object' && b !== null && !Array.isArray(b) ? (b as Record<string, unknown>) : {};
}
function forbidden(msg = 'Not allowed for your role'): never {
  throw new ApiError(403, 'FORBIDDEN', msg);
}

/** Claims, moderation decisions, integrations and mappings. */
@Injectable()
export class OnboardingService {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
  ) {}

  // ---------- Me ----------
  async me(p: Principal) {
    const orgs = await this.db.query<{ id: string; name: string; kind: string; status: string }>(
      `SELECT id, name, kind, status FROM organizations WHERE id = ANY($1::uuid[])`,
      [[...new Set(p.memberships.map((m) => m.orgId))]],
    );
    const byId = new Map(orgs.map((o) => [o.id, o]));
    return {
      id: p.userId,
      displayName: p.displayName,
      memberships: p.memberships.map((m) => ({
        orgId: m.orgId,
        orgName: byId.get(m.orgId)?.name ?? '',
        orgKind: m.orgKind,
        orgStatus: m.orgStatus,
        role: m.role,
        siteIds: m.siteIds,
      })),
      capabilities: { operator: operatorOrgIds(p).length > 0, moderator: isModerator(p), platformOps: isPlatformOps(p) },
    };
  }

  // ---------- Claims (O01 / A02) ----------
  async createClaim(p: Principal, raw: unknown) {
    const b = body(raw);
    const orgName = text(b.organizationName, 'organizationName', 120)!;
    const evidence = text(b.evidenceNote, 'evidenceNote', 2000)!;
    const siteId = b.siteId == null ? null : uuid(b.siteId, 'siteId');
    return this.db.tx(async (c) => {
      const open = (await c.query(`SELECT count(*)::int AS n FROM claims WHERE requested_by = $1 AND status = 'pending'`, [p.userId])).rows[0];
      if (open.n >= 5) throw new ApiError(429, 'TOO_MANY_CLAIMS', 'Too many pending claims');
      if (siteId && !(await c.query(`SELECT 1 FROM sites WHERE id = $1 AND lifecycle = 'published'`, [siteId])).rows[0]) {
        throw ApiError.unprocessable('INVALID_INPUT', 'siteId is not a published site');
      }
      // A claim always creates a new pending organization; it gains no authority until a moderator approves.
      const org = (await c.query<{ id: string }>(`INSERT INTO organizations (name, kind, status) VALUES ($1,'operator','pending') RETURNING id`,
        [orgName])).rows[0]!;
      const claim = (await c.query<{ id: string }>(
        `INSERT INTO claims (org_id, site_id, requested_by, evidence_note, status) VALUES ($1,$2,$3,$4,'pending') RETURNING id`,
        [org.id, siteId, p.userId, evidence])).rows[0]!;
      await audit(c, { orgId: org.id, actorId: p.userId, action: 'claim.create', targetType: 'claim', targetId: claim.id });
      return { id: claim.id, status: 'pending', orgId: org.id };
    });
  }

  async myClaims(p: Principal) {
    const rows = await this.db.query(
      `SELECT c.id, c.status, c.reason, c.created_at, c.reviewed_at, o.name AS org_name, o.id AS org_id
       FROM claims c JOIN organizations o ON o.id = c.org_id WHERE c.requested_by = $1 ORDER BY c.created_at DESC`,
      [p.userId],
    );
    return { items: rows.map((r) => ({ id: r.id, status: r.status, rejectionReason: r.status === 'rejected' ? r.reason : null,
      orgId: r.org_id, orgName: r.org_name, createdAt: r.created_at, reviewedAt: r.reviewed_at })), nextCursor: null };
  }

  async decideClaim(p: Principal, claimId: string, raw: unknown) {
    if (!isModerator(p)) forbidden();
    const b = body(raw);
    const decision = b.decision;
    if (decision !== 'approve' && decision !== 'reject') throw ApiError.unprocessable('INVALID_INPUT', 'decision must be approve or reject');
    const reason = text(b.reason, 'reason', 1000, decision === 'reject');
    uuid(claimId, 'claimId');
    return this.db.tx(async (c) => {
      const cl = (await c.query(`SELECT id, org_id, requested_by, status FROM claims WHERE id = $1 FOR UPDATE`, [claimId])).rows[0];
      if (!cl) throw ApiError.notFound('Claim not found');
      if (cl.status !== 'pending') throw ApiError.conflict('ALREADY_DECIDED', 'Claim already decided');
      if (cl.requested_by === p.userId) forbidden('You cannot review your own claim');
      const now = this.clock.now();
      await c.query(`UPDATE claims SET status = $2, reviewed_by = $3, reason = $4, reviewed_at = $5 WHERE id = $1`,
        [claimId, decision === 'approve' ? 'approved' : 'rejected', p.userId, reason, now]);
      if (decision === 'approve') {
        await c.query(`UPDATE organizations SET status = 'verified' WHERE id = $1`, [cl.org_id]);
        await c.query(`INSERT INTO org_members (org_id, user_id, role) VALUES ($1,$2,'owner') ON CONFLICT DO NOTHING`, [cl.org_id, cl.requested_by]);
      }
      await audit(c, { orgId: cl.org_id, actorId: p.userId, action: `claim.${decision}`, targetType: 'claim', targetId: claimId, reason });
      return { id: claimId, status: decision === 'approve' ? 'approved' : 'rejected' };
    });
  }

  // ---------- Moderation (A03) ----------
  async moderationQueue(p: Principal, type: string | undefined) {
    if (!isModerator(p)) forbidden();
    const t = type ?? 'site_versions';
    if (t === 'site_versions') {
      const rows = await this.db.query(
        `SELECT v.id, v.version, v.submitted_at, s.id AS site_id, s.name_th, s.lifecycle, s.public_version, o.name AS org_name, o.status AS org_status,
                u.display_name AS submitted_by
         FROM site_versions v JOIN sites s ON s.id = v.site_id JOIN organizations o ON o.id = s.org_id JOIN users u ON u.id = v.created_by
         WHERE v.state = 'submitted' ORDER BY v.submitted_at`,
      );
      return { items: rows.map((r) => ({ type: 'site_version', id: r.id, version: r.version, siteId: r.site_id, siteName: r.name_th,
        isNewSite: r.public_version === 0, orgName: r.org_name, orgVerified: r.org_status === 'verified', submittedBy: r.submitted_by,
        submittedAt: r.submitted_at })), nextCursor: null };
    }
    if (t === 'claims') {
      const rows = await this.db.query(
        `SELECT c.id, c.evidence_note, c.created_at, o.name AS org_name, s.name_th AS site_name, u.display_name AS requested_by
         FROM claims c JOIN organizations o ON o.id = c.org_id LEFT JOIN sites s ON s.id = c.site_id JOIN users u ON u.id = c.requested_by
         WHERE c.status = 'pending' ORDER BY c.created_at`,
      );
      return { items: rows.map((r) => ({ type: 'claim', id: r.id, orgName: r.org_name, siteName: r.site_name, evidenceNote: r.evidence_note,
        requestedBy: r.requested_by, createdAt: r.created_at })), nextCursor: null };
    }
    throw ApiError.badRequest('INVALID_PARAM', 'type must be site_versions or claims');
  }

  /** Side-by-side data for review: submitted draft vs current public projection. */
  async versionForReview(p: Principal, versionId: string) {
    if (!isModerator(p)) forbidden();
    uuid(versionId, 'versionId');
    const v = (await this.db.query<{ id: string; site_id: string; version: number; state: string; payload: SiteDraft }>(
      `SELECT id, site_id, version, state, payload FROM site_versions WHERE id = $1`, [versionId]))[0];
    if (!v) throw ApiError.notFound('Version not found');
    const site = (await this.db.query<{ public_version: number; org_name: string; org_status: string }>(
      `SELECT s.public_version, o.name AS org_name, o.status AS org_status FROM sites s JOIN organizations o ON o.id = s.org_id WHERE s.id = $1`,
      [v.site_id]))[0]!;
    const c = await this.db.pool.connect();
    try {
      const live = site.public_version > 0 ? await projectionToDraft(c, v.site_id, this.clock.now()) : null;
      return { id: v.id, siteId: v.site_id, version: v.version, state: v.state, orgName: site.org_name, orgVerified: site.org_status === 'verified',
        draft: v.payload, live, publicVersion: site.public_version, problems: submitProblems(v.payload) };
    } finally {
      c.release();
    }
  }

  /** ADM-02: approve publishes the projection atomically; reject keeps the live catalog. Both audited. */
  async decideVersion(p: Principal, versionId: string, raw: unknown) {
    if (!isModerator(p)) forbidden();
    uuid(versionId, 'versionId');
    const b = body(raw);
    const decision = b.decision;
    if (decision !== 'approve' && decision !== 'reject') throw ApiError.unprocessable('INVALID_INPUT', 'decision must be approve or reject');
    const reason = text(b.reason, 'reason', 1000, decision === 'reject');
    return this.db.tx(async (c) => {
      const v = (await c.query<{ id: string; site_id: string; version: number; state: string; payload: SiteDraft; created_by: string }>(
        `SELECT id, site_id, version, state, payload, created_by FROM site_versions WHERE id = $1 FOR UPDATE`, [versionId])).rows[0];
      if (!v) throw ApiError.notFound('Version not found');
      if (v.state !== 'submitted') throw ApiError.conflict('NOT_SUBMITTED', `Version is ${v.state}`);
      if (v.created_by === p.userId) forbidden('You cannot review your own submission');
      const site = (await c.query<{ org_id: string; lifecycle: string; org_status: string }>(
        `SELECT s.org_id, s.lifecycle, o.status AS org_status FROM sites s JOIN organizations o ON o.id = s.org_id WHERE s.id = $1 FOR UPDATE OF s`,
        [v.site_id])).rows[0]!;
      const now = this.clock.now();
      if (decision === 'approve') {
        if (site.org_status !== 'verified') throw ApiError.conflict('ORG_NOT_VERIFIED', 'Organization is not verified'); // OPS-01
        if (!['draft', 'published', 'suspended'].includes(site.lifecycle)) throw ApiError.conflict('SITE_CLOSED', 'Site is merged or archived');
        const problems = submitProblems(v.payload);
        if (problems.length) throw new ApiError(422, 'INCOMPLETE_DRAFT', 'Draft is incomplete', { problems });
        await applyProjection(c, v.site_id, v.payload, v.version, now);
        await c.query(`UPDATE site_versions SET state = 'superseded' WHERE site_id = $1 AND state = 'approved'`, [v.site_id]);
      }
      await c.query(`UPDATE site_versions SET state = $2, reviewed_by = $3, review_note = $4, reviewed_at = $5 WHERE id = $1`,
        [versionId, decision === 'approve' ? 'approved' : 'rejected', p.userId, reason, now]);
      if (decision === 'approve') {
        await c.query(`INSERT INTO outbox (topic, aggregate_id, payload) VALUES ('site.published', $1, $2)`,
          [v.site_id, { siteId: v.site_id, version: v.version }]);
      }
      await audit(c, { orgId: site.org_id, actorId: p.userId, action: `site.${decision}`, targetType: 'site', targetId: v.site_id, reason,
        metadata: { versionId, version: v.version } });
      return { id: versionId, status: decision === 'approve' ? 'approved' : 'rejected' };
    });
  }

  // ---------- Integrations (O05/O06, A05) ----------
  async listIntegrations(p: Principal, orgId: string | undefined) {
    let orgs = orgId ? [uuid(orgId, 'orgId')] : operatorOrgIds(p);
    // Platform ops oversee every tenant's integrations (A05).
    if (!orgId && isPlatformOps(p)) orgs = (await this.db.query<{ id: string }>(`SELECT id FROM organizations WHERE kind <> 'platform'`)).map((o) => o.id);
    const visible = orgs.filter((o) => canReadOrg(p, o) || canManageIntegrations(p, o) || isPlatformOps(p));
    if (orgId && visible.length === 0) throw ApiError.notFound('Organization not found');
    const rows = await this.db.query(
      `SELECT i.id, i.org_id, i.name, i.kind, i.enabled, i.created_at, (i.credential_ref <> 'pending') AS has_credential,
         (SELECT max(received_at) FROM provider_events e WHERE e.integration_id = i.id) AS last_received_at,
         (SELECT count(*)::int FROM provider_events e WHERE e.integration_id = i.id AND e.received_at > now() - interval '1 hour') AS events_last_hour
       FROM integrations i WHERE i.org_id = ANY($1::uuid[]) ORDER BY i.created_at`,
      [visible],
    );
    const maps = await this.db.query(
      `SELECT m.id, m.integration_id, m.external_stream_id, m.site_id, s.name_th AS site_name, m.zone_id, z.name_th AS zone_name, m.vehicle_type,
              m.authoritative, m.enabled, m.freshness_seconds, l.observed_at, l.fresh_until, l.available, l.capacity
       FROM source_mappings m JOIN sites s ON s.id = m.site_id LEFT JOIN zones z ON z.id = m.zone_id
       LEFT JOIN availability_latest l ON l.mapping_id = m.id
       WHERE m.integration_id = ANY($1::uuid[]) ORDER BY s.name_th, z.name_th`,
      [rows.map((r) => r.id)],
    );
    const now = this.clock.now();
    return {
      items: rows.map((r) => ({
        id: r.id, orgId: r.org_id, name: r.name, kind: r.kind, enabled: r.enabled, hasCredential: r.has_credential,
        lastReceivedAt: r.last_received_at, eventsLastHour: r.events_last_hour,
        canManage: canManageIntegrations(p, r.org_id),
        mappings: maps.filter((m) => m.integration_id === r.id).map((m) => ({
          id: m.id, externalStreamId: m.external_stream_id, siteId: m.site_id, siteName: m.site_name, zoneId: m.zone_id, zoneName: m.zone_name,
          vehicleType: m.vehicle_type, authoritative: m.authoritative, enabled: m.enabled, freshnessSeconds: m.freshness_seconds,
          lastObservedAt: m.observed_at, fresh: m.fresh_until ? new Date(m.fresh_until) > now : false, available: m.available, capacity: m.capacity,
        })),
      })),
      nextCursor: null,
    };
  }

  async createIntegration(p: Principal, raw: unknown) {
    const b = body(raw);
    const orgId = uuid(b.orgId, 'orgId');
    if (!canManageIntegrations(p, orgId)) forbidden();
    const name = text(b.name, 'name', 80)!;
    const kind = b.kind;
    if (typeof kind !== 'string' || !(INTEGRATION_KINDS as readonly string[]).includes(kind)) {
      throw ApiError.unprocessable('INVALID_INPUT', `kind must be one of ${INTEGRATION_KINDS.join(', ')}`);
    }
    return this.db.tx(async (c) => {
      // Disabled with no credential until platform ops verifies and issues one (enable/rotate is "request" for operators).
      const i = (await c.query<{ id: string }>(
        `INSERT INTO integrations (org_id, name, kind, credential_ref, enabled) VALUES ($1,$2,$3,'pending',false) RETURNING id`,
        [orgId, name, kind])).rows[0]!;
      await audit(c, { orgId, actorId: p.userId, action: 'integration.create', targetType: 'integration', targetId: i.id });
      return { id: i.id, status: 'pending' };
    });
  }

  async proposeMapping(p: Principal, integrationId: string, raw: unknown) {
    uuid(integrationId, 'integrationId');
    const b = body(raw);
    const stream = text(b.externalStreamId, 'externalStreamId', 128)!;
    if (!STREAM_RE.test(stream)) throw ApiError.unprocessable('INVALID_INPUT', 'externalStreamId has invalid characters');
    const siteId = uuid(b.siteId, 'siteId');
    const zoneId = b.zoneId == null ? null : uuid(b.zoneId, 'zoneId');
    const vehicleType = b.vehicleType == null ? 'all' : text(b.vehicleType, 'vehicleType', 20)!;
    if (!['all', 'car', 'motorcycle', 'ev', 'accessible', 'van'].includes(vehicleType)) throw ApiError.unprocessable('INVALID_INPUT', 'unknown vehicleType');
    const ttl = b.freshnessSeconds == null ? 120 : b.freshnessSeconds;
    if (typeof ttl !== 'number' || !Number.isInteger(ttl) || ttl < 30 || ttl > 86400) throw ApiError.unprocessable('INVALID_INPUT', 'freshnessSeconds 30–86400');
    return this.db.tx(async (c) => {
      const i = (await c.query<{ org_id: string }>(`SELECT org_id FROM integrations WHERE id = $1`, [integrationId])).rows[0];
      if (!i || !(canReadOrg(p, i.org_id) || canManageIntegrations(p, i.org_id))) throw ApiError.notFound('Integration not found');
      if (!canManageIntegrations(p, i.org_id)) forbidden();
      const site = (await c.query<{ org_id: string }>(`SELECT org_id FROM sites WHERE id = $1`, [siteId])).rows[0];
      // Same-org mapping only (schema note); other orgs' sites look missing.
      if (!site || site.org_id !== i.org_id || !canReadSite(p, { id: siteId, orgId: site.org_id })) throw ApiError.unprocessable('INVALID_INPUT', 'siteId not found');
      if (zoneId && !(await c.query(`SELECT 1 FROM zones WHERE id = $1 AND site_id = $2 AND active`, [zoneId, siteId])).rows[0]) {
        throw ApiError.unprocessable('INVALID_INPUT', 'zoneId not found in this site');
      }
      try {
        const m = (await c.query<{ id: string }>(
          `INSERT INTO source_mappings (integration_id, external_stream_id, site_id, zone_id, vehicle_type, authoritative, enabled, freshness_seconds)
           VALUES ($1,$2,$3,$4,$5,false,true,$6) RETURNING id`,
          [integrationId, stream, siteId, zoneId, vehicleType, ttl])).rows[0]!;
        await audit(c, { orgId: i.org_id, actorId: p.userId, action: 'mapping.propose', targetType: 'mapping', targetId: m.id });
        return { id: m.id, status: 'proposed' };
      } catch (e) {
        if ((e as { code?: string }).code === '23505') throw ApiError.conflict('DUPLICATE_STREAM', 'This stream is already mapped');
        throw e;
      }
    });
  }

  /** Platform ops: enable/disable an integration and bind its credential reference. Reason required. */
  async setIntegrationEnabled(p: Principal, integrationId: string, raw: unknown) {
    if (!isPlatformOps(p)) forbidden();
    uuid(integrationId, 'integrationId');
    const b = body(raw);
    if (typeof b.enabled !== 'boolean') throw ApiError.unprocessable('INVALID_INPUT', 'enabled must be true or false');
    const reason = text(b.reason, 'reason', 500)!;
    const credentialRef = b.credentialRef == null ? null : text(b.credentialRef, 'credentialRef', 200)!;
    if (credentialRef && !/^(vault|env):[A-Za-z0-9_./-]+$/.test(credentialRef)) throw ApiError.unprocessable('INVALID_INPUT', 'credentialRef must be vault:… or env:…');
    return this.db.tx(async (c) => {
      const i = (await c.query<{ org_id: string; credential_ref: string }>(`SELECT org_id, credential_ref FROM integrations WHERE id = $1 FOR UPDATE`,
        [integrationId])).rows[0];
      if (!i) throw ApiError.notFound('Integration not found');
      const ref = credentialRef ?? i.credential_ref;
      if (b.enabled && ref === 'pending') throw ApiError.unprocessable('INVALID_INPUT', 'credentialRef is required to enable');
      await c.query(`UPDATE integrations SET enabled = $2, credential_ref = $3 WHERE id = $1`, [integrationId, b.enabled, ref]);
      await audit(c, { orgId: i.org_id, actorId: p.userId, action: b.enabled ? 'integration.enable' : 'integration.disable',
        targetType: 'integration', targetId: integrationId, reason, metadata: { credentialChanged: credentialRef !== null } });
      return { id: integrationId, status: b.enabled ? 'enabled' : 'disabled' };
    });
  }

  /** Platform ops: make a mapping the authoritative source for its scope (site managers cannot). */
  async setAuthority(p: Principal, mappingId: string, raw: unknown) {
    if (!isPlatformOps(p)) forbidden();
    uuid(mappingId, 'mappingId');
    const b = body(raw);
    if (typeof b.authoritative !== 'boolean') throw ApiError.unprocessable('INVALID_INPUT', 'authoritative must be true or false');
    const reason = text(b.reason, 'reason', 500)!;
    return this.db.tx(async (c) => {
      const m = (await c.query<{ site_id: string; org_id: string }>(
        `SELECT m.site_id, i.org_id FROM source_mappings m JOIN integrations i ON i.id = m.integration_id WHERE m.id = $1 FOR UPDATE OF m`,
        [mappingId])).rows[0];
      if (!m) throw ApiError.notFound('Mapping not found');
      try {
        await c.query(`UPDATE source_mappings SET authoritative = $2 WHERE id = $1`, [mappingId, b.authoritative]);
      } catch (e) {
        if ((e as { code?: string }).code === '23505') {
          throw ApiError.conflict('AUTHORITY_CONFLICT', 'Another stream is already authoritative for this scope; revoke it first');
        }
        throw e;
      }
      await audit(c, { orgId: m.org_id, actorId: p.userId, action: b.authoritative ? 'mapping.authorize' : 'mapping.revoke_authority',
        targetType: 'mapping', targetId: mappingId, reason });
      return { id: mappingId, status: b.authoritative ? 'authoritative' : 'non_authoritative' };
    });
  }

  // ---------- Audit (A08) ----------
  async auditLog(p: Principal, targetId: string | undefined) {
    if (!platformAdmin(p)) forbidden();
    const rows = await this.db.query(
      `SELECT a.id, a.action, a.target_type, a.target_id, a.reason, a.created_at, a.org_id, u.display_name AS actor
       FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
       WHERE ($1::uuid IS NULL OR a.target_id = $1) ORDER BY a.created_at DESC LIMIT 200`,
      [targetId ? uuid(targetId, 'targetId') : null],
    );
    return { items: rows.map((r) => ({ id: r.id, action: r.action, targetType: r.target_type, targetId: r.target_id, reason: r.reason,
      orgId: r.org_id, actor: r.actor, at: r.created_at })), nextCursor: null };
  }
}

function platformAdmin(p: Principal) {
  return p.memberships.some((m) => m.orgKind === 'platform' && m.orgStatus === 'verified' && m.role === 'platform_admin');
}
