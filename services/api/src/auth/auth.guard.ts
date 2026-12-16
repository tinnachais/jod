import { CanActivate, createParamDecorator, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ApiError } from '../common/api-error';
import { Db } from '../db/db.service';
import { Membership, Principal } from './access';
import { TokenVerifier } from './token-verifier';

type AuthedRequest = Request & { principal?: Principal };

/** Requires a valid bearer token; resolves (or first-time creates) the user and loads memberships server-side. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenVerifier,
    private readonly db: Db,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const h = req.header('authorization') ?? '';
    const m = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/.exec(h);
    if (!m) throw ApiError.unauthorized();
    const t = await this.tokens.verify(m[1]!);
    if (!t) throw ApiError.unauthorized('INVALID_TOKEN', 'Token invalid or expired');
    req.principal = await this.resolve(t.issuer, t.subject, t.name);
    return true;
  }

  private async resolve(issuer: string, subject: string, name?: string): Promise<Principal> {
    const user = await this.db.tx(async (c) => {
      const found = (
        await c.query<{ id: string; display_name: string | null; status: string }>(
          `SELECT u.id, u.display_name, u.status FROM identities i JOIN users u ON u.id = i.user_id
           WHERE i.issuer = $1 AND i.subject = $2`,
          [issuer, subject],
        )
      ).rows[0];
      if (found) return found;
      const u = (
        await c.query<{ id: string; display_name: string | null; status: string }>(
          `INSERT INTO users (display_name) VALUES ($1) RETURNING id, display_name, status`,
          [name ?? null],
        )
      ).rows[0]!;
      await c.query(`INSERT INTO identities (user_id, issuer, subject) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [u.id, issuer, subject]);
      return u;
    });
    if (user.status !== 'active') throw ApiError.unauthorized('ACCOUNT_DISABLED', 'Account is not active');
    const memberships = await this.db.query<Membership>(
      `SELECT m.id AS "memberId", m.org_id AS "orgId", o.kind AS "orgKind", o.status AS "orgStatus", m.role,
              COALESCE(array_agg(ms.site_id) FILTER (WHERE ms.site_id IS NOT NULL), '{}') AS "siteIds"
       FROM org_members m JOIN organizations o ON o.id = m.org_id
       LEFT JOIN member_sites ms ON ms.member_id = m.id
       WHERE m.user_id = $1 AND m.status = 'active'
       GROUP BY m.id, o.kind, o.status`,
      [user.id],
    );
    return { userId: user.id, displayName: user.display_name, memberships };
  }
}

export const CurrentPrincipal = createParamDecorator((_: unknown, ctx: ExecutionContext): Principal => {
  const p = ctx.switchToHttp().getRequest<AuthedRequest>().principal;
  if (!p) throw ApiError.unauthorized();
  return p;
});
