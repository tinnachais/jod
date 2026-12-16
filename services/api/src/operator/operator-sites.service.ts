import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { canEditSite, canReadSite, canWriteOrg, Principal } from '../auth/access';
import { ApiError } from '../common/api-error';
import { audit } from '../common/audit';
import { Clock } from '../common/clock';
import { Db } from '../db/db.service';
import { projectionToDraft } from './projection';
import { DraftError, parseDraft, SiteDraft, submitProblems } from './site-draft';

interface SiteRef {
  id: string;
  orgId: string;
  lifecycle: string;
  publicVersion: number;
}

export function draftError(e: unknown): never {
  if (e instanceof DraftError) throw ApiError.unprocessable('INVALID_DRAFT', `${e.field} ${e.message}`);
  throw e;
}

/**
 * Operator catalog workflow (docs/handoff/Workflows.md "Operator onboarding/publication"):
 * draft → submit → moderator approve/reject. The published projection never changes until approval.
 */
@Injectable()
export class OperatorSitesService {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
  ) {}

  async list(p: Principal, orgId?: string) {
    const rows = await this.db.query<{
      id: string; org_id: string; org_name: string; slug: string; name_th: string; lifecycle: string; public_version: number;
      updated_at: Date; open_version: number | null; open_state: string | null; last_rejection: string | null;
    }>(
      `SELECT s.id, s.org_id, o.name AS org_name, s.slug, s.name_th, s.lifecycle, s.public_version, s.updated_at,
              ov.version AS open_version, ov.state AS open_state,
              (SELECT review_note FROM site_versions r WHERE r.site_id = s.id AND r.state = 'rejected' ORDER BY version DESC LIMIT 1) AS last_rejection
       FROM sites s JOIN organizations o ON o.id = s.org_id
       LEFT JOIN site_versions ov ON ov.site_id = s.id AND ov.state IN ('draft','submitted')
       WHERE ($1::uuid IS NULL OR s.org_id = $1) AND s.lifecycle <> 'archived'
       ORDER BY s.name_th`,
      [orgId ?? null],
    );
    return {
      items: rows
        .filter((r) => canReadSite(p, { id: r.id, orgId: r.org_id }))
        .map((r) => ({
          id: r.id,
          orgId: r.org_id,
          orgName: r.org_name,
          slug: r.slug,
          nameTh: r.name_th,
          lifecycle: r.lifecycle,
          publicVersion: r.public_version,
          openVersion: r.open_version,
          openState: r.open_state,
          lastRejection: r.open_state ? null : r.last_rejection,
          canEdit: canEditSite(p, { id: r.id, orgId: r.org_id }),
          updatedAt: r.updated_at.toISOString(),
        })),
      nextCursor: null,
    };
  }

  async create(p: Principal, body: unknown) {
    const b = (typeof body === 'object' && body) as { orgId?: unknown; draft?: unknown };
    const orgId = typeof b?.orgId === 'string' ? b.orgId : '';
    if (!canWriteOrg(p, orgId)) throw new ApiError(403, 'FORBIDDEN', 'You cannot add sites to this organization');
    let d: SiteDraft;
    try {
      d = parseDraft(b.draft);
    } catch (e) {
      draftError(e);
    }
    return this.db.tx(async (c) => {
      const slug = await uniqueSlug(c, d.nameEn ?? d.nameTh);
      const site = (
        await c.query<{ id: string }>(
          `INSERT INTO sites (org_id, slug, name_th, name_en, address_th, address_en, province, district, point, site_type, timezone,
             lifecycle, aggregate_mode, aliases, amenities, vehicle_rules, contacts)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,ST_SetSRID(ST_MakePoint($9,$10),4326)::geography,$11,$12,'draft',$13,$14,$15,$16,$17)
           RETURNING id`,
          [orgId, slug, d.nameTh, d.nameEn, d.addressTh, d.addressEn, d.province, d.district, d.point.lng, d.point.lat, d.siteType,
            d.timezone, d.aggregateMode, d.aliases, d.amenities, d.vehicleRules, d.contact],
        )
      ).rows[0]!;
      const v = (
        await c.query<{ id: string }>(
          `INSERT INTO site_versions (site_id, version, base_version, payload, state, created_by) VALUES ($1,1,0,$2,'draft',$3) RETURNING id`,
          [site.id, d, p.userId],
        )
      ).rows[0]!;
      await audit(c, { orgId, actorId: p.userId, action: 'site.create', targetType: 'site', targetId: site.id, metadata: { versionId: v.id } });
      return { id: site.id, status: 'draft', version: 1, slug };
    });
  }

  /** Current editable state: the open version if any, otherwise the published projection at its version. */
  async getDraft(p: Principal, siteId: string) {
    const site = await this.site(p, siteId, 'read');
    const open = (
      await this.db.query<{ id: string; version: number; state: string; payload: SiteDraft; review_note: string | null; created_at: Date }>(
        `SELECT id, version, state, payload, review_note, created_at FROM site_versions WHERE site_id = $1 AND state IN ('draft','submitted')`,
        [siteId],
      )
    )[0];
    const head = await this.headVersion(this.db.pool, site);
    if (open) {
      return { siteId, version: open.version, state: open.state, draft: open.payload, publicVersion: site.publicVersion, lifecycle: site.lifecycle,
        canEdit: canEditSite(p, site) && open.state === 'draft', lastRejection: null };
    }
    // No open version: continue from a rejected version if it is the newest, else from the live projection.
    const latest = (
      await this.db.query<{ version: number; state: string; payload: SiteDraft; review_note: string | null }>(
        `SELECT version, state, payload, review_note FROM site_versions WHERE site_id = $1 ORDER BY version DESC LIMIT 1`,
        [siteId],
      )
    )[0];
    if (latest?.state === 'rejected' && latest.version === head) {
      return { siteId, version: head, state: 'rejected', draft: latest.payload, publicVersion: site.publicVersion, lifecycle: site.lifecycle,
        canEdit: canEditSite(p, site), lastRejection: latest.review_note };
    }
    const c = await this.db.pool.connect();
    try {
      const d = await projectionToDraft(c, siteId, this.clock.now());
      return { siteId, version: head, state: site.publicVersion > 0 ? 'published' : 'draft', draft: d, publicVersion: site.publicVersion,
        lifecycle: site.lifecycle, canEdit: canEditSite(p, site), lastRejection: null };
    } finally {
      c.release();
    }
  }

  async saveDraft(p: Principal, siteId: string, body: unknown) {
    const b = (typeof body === 'object' && body) as Record<string, unknown>;
    const baseVersion = b?.baseVersion;
    if (typeof baseVersion !== 'number' || !Number.isSafeInteger(baseVersion) || baseVersion < 0) {
      throw ApiError.unprocessable('INVALID_DRAFT', 'baseVersion is required');
    }
    let d: SiteDraft;
    try {
      d = parseDraft(b);
    } catch (e) {
      draftError(e);
    }
    return this.db.tx(async (c) => {
      const site = await this.site(p, siteId, 'edit', c, true);
      const head = await this.headVersion(c, site);
      const open = (await c.query<{ id: string; state: string }>(
        `SELECT id, state FROM site_versions WHERE site_id = $1 AND state IN ('draft','submitted')`, [siteId])).rows[0];
      if (open?.state === 'submitted') throw ApiError.conflict('PENDING_REVIEW', 'This site is waiting for review; edits are locked');
      // OPS-02: a stale editor (based on an older version) gets 409 and must reload.
      if (baseVersion !== head) throw ApiError.conflict('VERSION_CONFLICT', `Edited version ${baseVersion} is not the latest (${head})`);
      if (open) await c.query(`UPDATE site_versions SET state = 'superseded' WHERE id = $1`, [open.id]);
      const v = (
        await c.query<{ id: string }>(
          `INSERT INTO site_versions (site_id, version, base_version, payload, state, created_by) VALUES ($1,$2,$3,$4,'draft',$5) RETURNING id`,
          [siteId, head + 1, baseVersion, d, p.userId],
        )
      ).rows[0]!;
      await audit(c, { orgId: site.orgId, actorId: p.userId, action: 'site.draft.save', targetType: 'site', targetId: siteId,
        metadata: { version: head + 1 } });
      return { id: v.id, status: 'draft', version: head + 1 };
    });
  }

  async submit(p: Principal, siteId: string, body: unknown) {
    const version = (body as { version?: unknown } | null)?.version;
    return this.db.tx(async (c) => {
      const site = await this.site(p, siteId, 'edit', c, true);
      const open = (await c.query<{ id: string; version: number; state: string; payload: SiteDraft }>(
        `SELECT id, version, state, payload FROM site_versions WHERE site_id = $1 AND state IN ('draft','submitted') FOR UPDATE`, [siteId])).rows[0];
      if (!open) throw ApiError.conflict('NO_DRAFT', 'There is no draft to submit');
      if (open.state === 'submitted') throw ApiError.conflict('PENDING_REVIEW', 'Already submitted');
      if (version !== undefined && version !== open.version) throw ApiError.conflict('VERSION_CONFLICT', 'Draft changed; reload before submitting');
      const problems = submitProblems(open.payload);
      if (problems.length) throw new ApiError(422, 'INCOMPLETE_DRAFT', 'Draft is not ready for review', { problems });
      await c.query(`UPDATE site_versions SET state = 'submitted', submitted_at = $2 WHERE id = $1`, [open.id, this.clock.now()]);
      await audit(c, { orgId: site.orgId, actorId: p.userId, action: 'site.submit', targetType: 'site', targetId: siteId,
        metadata: { version: open.version } });
      return { id: open.id, status: 'submitted', version: open.version };
    });
  }

  /** Withdraw a submitted version back to draft (operator changed their mind before review). */
  async withdraw(p: Principal, siteId: string) {
    return this.db.tx(async (c) => {
      const site = await this.site(p, siteId, 'edit', c, true);
      const r = await c.query<{ id: string; version: number }>(
        `UPDATE site_versions SET state = 'draft', submitted_at = NULL WHERE site_id = $1 AND state = 'submitted' RETURNING id, version`, [siteId]);
      if (!r.rows[0]) throw ApiError.conflict('NOT_SUBMITTED', 'Nothing to withdraw');
      await audit(c, { orgId: site.orgId, actorId: p.userId, action: 'site.withdraw', targetType: 'site', targetId: siteId });
      return { id: r.rows[0].id, status: 'draft', version: r.rows[0].version };
    });
  }

  private async headVersion(c: Pick<PoolClient, 'query'>, site: SiteRef): Promise<number> {
    const max = (await c.query<{ v: number | null }>(`SELECT max(version) AS v FROM site_versions WHERE site_id = $1`, [site.id])).rows[0]?.v ?? 0;
    return Math.max(max, site.publicVersion);
  }

  /** Loads a site and enforces scope; out-of-scope sites are indistinguishable from missing ones (404). */
  private async site(p: Principal, siteId: string, need: 'read' | 'edit', c: Pick<PoolClient, 'query'> = this.db.pool, lock = false): Promise<SiteRef> {
    if (!/^[0-9a-f-]{36}$/i.test(siteId)) throw ApiError.notFound('Site not found');
    const s = (
      await c.query<SiteRef>(
        `SELECT id, org_id AS "orgId", lifecycle, public_version AS "publicVersion" FROM sites WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`,
        [siteId],
      )
    ).rows[0];
    if (!s || !canReadSite(p, s)) throw ApiError.notFound('Site not found');
    if (need === 'edit') {
      if (!canEditSite(p, s)) throw new ApiError(403, 'FORBIDDEN', 'You can view but not edit this site');
      if (s.lifecycle === 'merged' || s.lifecycle === 'archived') throw ApiError.conflict('SITE_CLOSED', 'Site is merged or archived');
    }
    return s;
  }
}

async function uniqueSlug(c: Pick<PoolClient, 'query'>, name: string): Promise<string> {
  const base =
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'site';
  for (let i = 0; i < 20; i++) {
    const slug = i === 0 ? base : `${base}-${Math.random().toString(36).slice(2, 6)}`;
    if (!(await c.query(`SELECT 1 FROM sites WHERE slug = $1`, [slug])).rows[0]) return slug;
  }
  throw new Error('could not allocate slug');
}
