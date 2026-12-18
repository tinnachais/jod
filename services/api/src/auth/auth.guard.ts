import { CanActivate, createParamDecorator, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ApiError } from '../common/api-error';
import { Principal } from './access';
import { JOD_ISSUER } from './session-tokens';
import { TokenVerifier } from './token-verifier';
import { UsersService } from './users.service';

type AuthedRequest = Request & { principal?: Principal };

/**
 * Requires a valid bearer token and loads the user's memberships server-side. A JOD session token names the user
 * directly; an external/dev token is mapped through identities (the account is created on first sign-in).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenVerifier,
    private readonly users: UsersService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const h = req.header('authorization') ?? '';
    const m = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/.exec(h);
    if (!m) throw ApiError.unauthorized();
    const t = await this.tokens.verify(m[1]!);
    if (!t) throw ApiError.unauthorized('INVALID_TOKEN', 'Token invalid or expired');
    const userId = t.issuer === JOD_ISSUER ? t.subject : (await this.users.findOrCreate(t.issuer, t.subject, t.name)).id;
    req.principal = await this.users.principal(userId, t.issuer === JOD_ISSUER ? (t.issuedAt ?? 0) : undefined);
    return true;
  }
}

export const CurrentPrincipal = createParamDecorator((_: unknown, ctx: ExecutionContext): Principal => {
  const p = ctx.switchToHttp().getRequest<AuthedRequest>().principal;
  if (!p) throw ApiError.unauthorized();
  return p;
});
