import { Injectable, Logger } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify, JWTPayload } from 'jose';
import { JOD_ISSUER, SessionTokens } from './session-tokens';

export interface VerifiedToken {
  issuer: string;
  subject: string;
  name?: string;
  /** Seconds since epoch; JOD session tokens only (checked against users.tokens_valid_after). */
  issuedAt?: number;
}

export const DEV_ISSUER = 'jod-dev';

/**
 * Bearer token verification.
 * Production: JOD's own session tokens (issuer "jod", subject = users.id), issued after LINE Login (decision O3).
 * Optional: an external OIDC provider via OIDC_ISSUER + OIDC_AUDIENCE (+ OIDC_JWKS_URL); unused on jod.guru.
 * Development/CI: HS256 tokens signed with DEV_AUTH_SECRET and issuer "jod-dev" — refused when NODE_ENV=production.
 */
@Injectable()
export class TokenVerifier {
  private readonly log = new Logger('Auth');
  private readonly oidc?: { issuer: string; audience: string; jwks: ReturnType<typeof createRemoteJWKSet> };
  private readonly devKey?: Uint8Array;

  constructor(private readonly sessions: SessionTokens) {
    const issuer = process.env.OIDC_ISSUER;
    const audience = process.env.OIDC_AUDIENCE;
    if (issuer && audience) {
      const jwksUrl = process.env.OIDC_JWKS_URL ?? `${issuer.replace(/\/$/, '')}/.well-known/jwks.json`;
      this.oidc = { issuer, audience, jwks: createRemoteJWKSet(new URL(jwksUrl)) };
    }
    const dev = process.env.DEV_AUTH_SECRET;
    if (dev && process.env.NODE_ENV !== 'production') {
      if (dev.length < 16) throw new Error('DEV_AUTH_SECRET must be at least 16 characters');
      this.devKey = new TextEncoder().encode(dev);
    }
  }

  async verify(token: string): Promise<VerifiedToken | null> {
    let payload: JWTPayload | undefined;
    try {
      const iss = peekIssuer(token);
      if (iss === JOD_ISSUER && this.sessions.enabled) {
        const s = await this.sessions.verify(token);
        return { issuer: JOD_ISSUER, subject: s.userId, issuedAt: s.iat ?? 0 };
      }
      if (iss === DEV_ISSUER && this.devKey) {
        payload = (await jwtVerify(token, this.devKey, { issuer: DEV_ISSUER, audience: 'jod-api', algorithms: ['HS256'] })).payload;
      } else if (this.oidc && iss === this.oidc.issuer) {
        payload = (
          await jwtVerify(token, this.oidc.jwks, { issuer: this.oidc.issuer, audience: this.oidc.audience, algorithms: ['RS256', 'ES256'] })
        ).payload;
      }
    } catch (e) {
      this.log.debug(`token rejected: ${(e as Error).name}`);
      return null;
    }
    if (!payload?.iss || !payload.sub || !payload.exp) return null; // expiry is mandatory
    return { issuer: payload.iss, subject: payload.sub, name: typeof payload.name === 'string' ? payload.name : undefined };
  }
}

function peekIssuer(token: string): string | undefined {
  const part = token.split('.')[1];
  if (!part) return undefined;
  try {
    const iss = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')).iss;
    return typeof iss === 'string' ? iss : undefined;
  } catch {
    return undefined;
  }
}
