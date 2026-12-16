/**
 * Server-resolved roles (docs/handoff/RBAC.md). A role is permission + scope, never a global bypass.
 * Platform roles only count when held in an organization of kind 'platform'.
 */

export type Role =
  | 'owner' | 'org_admin' | 'site_manager' | 'integration_engineer' | 'analyst'
  | 'moderator' | 'support' | 'finance' | 'platform_admin' | 'platform_ops';

export interface Membership {
  memberId: string;
  orgId: string;
  orgKind: 'operator' | 'platform' | 'partner';
  orgStatus: 'pending' | 'verified' | 'suspended';
  role: Role;
  siteIds: string[];
}

export interface Principal {
  userId: string;
  displayName: string | null;
  memberships: Membership[];
}

const ORG_WRITE: Role[] = ['owner', 'org_admin'];
const ORG_READ: Role[] = ['owner', 'org_admin', 'integration_engineer', 'analyst', 'support'];

function activeOperator(m: Membership) {
  return m.orgKind !== 'platform' && m.orgStatus === 'verified';
}

export function platformRoles(p: Principal): Set<Role> {
  return new Set(p.memberships.filter((m) => m.orgKind === 'platform' && m.orgStatus === 'verified').map((m) => m.role));
}

export function isModerator(p: Principal) {
  const r = platformRoles(p);
  return r.has('moderator') || r.has('platform_admin');
}

export function isPlatformOps(p: Principal) {
  const r = platformRoles(p);
  return r.has('platform_ops') || r.has('platform_admin');
}

export function canWriteOrg(p: Principal, orgId: string) {
  return p.memberships.some((m) => activeOperator(m) && m.orgId === orgId && ORG_WRITE.includes(m.role));
}

export function canReadOrg(p: Principal, orgId: string) {
  return p.memberships.some((m) => activeOperator(m) && m.orgId === orgId && ORG_READ.includes(m.role)) || canWriteOrg(p, orgId);
}

export function canEditSite(p: Principal, site: { id: string; orgId: string }) {
  return (
    canWriteOrg(p, site.orgId) ||
    p.memberships.some((m) => activeOperator(m) && m.orgId === site.orgId && m.role === 'site_manager' && m.siteIds.includes(site.id))
  );
}

export function canReadSite(p: Principal, site: { id: string; orgId: string }) {
  return (
    canEditSite(p, site) ||
    canReadOrg(p, site.orgId) ||
    // Integrators see assigned sites only.
    p.memberships.some((m) => activeOperator(m) && m.orgId === site.orgId && m.role === 'integration_engineer' && m.siteIds.includes(site.id))
  );
}

export function canManageIntegrations(p: Principal, orgId: string) {
  return p.memberships.some((m) => activeOperator(m) && m.orgId === orgId && ['owner', 'org_admin', 'integration_engineer'].includes(m.role));
}

/** Organizations the principal may see in the operator portal. */
export function operatorOrgIds(p: Principal): string[] {
  return [...new Set(p.memberships.filter(activeOperator).map((m) => m.orgId))];
}
