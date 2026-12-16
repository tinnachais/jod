import type { PoolClient } from 'pg';

/** Immutable audit row, written in the same transaction as the change it records. */
export async function audit(
  c: Pick<PoolClient, 'query'>,
  e: { orgId: string | null; actorId: string; action: string; targetType: string; targetId: string | null; reason?: string | null; metadata?: object },
) {
  await c.query(
    `INSERT INTO audit_log (org_id, actor_id, action, target_type, target_id, reason, metadata) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [e.orgId, e.actorId, e.action, e.targetType, e.targetId, e.reason ?? null, e.metadata ?? {}],
  );
}
