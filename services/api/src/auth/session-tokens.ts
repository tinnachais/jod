import { Injectable } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';

/** Issuer of JOD's own session tokens. Their subject is a JOD user id (users.id), not an external identity. */
export const JOD_ISSUER = 'jod';
const AUDIENCE = 'jod-api';

/**
 * JOD is its own identity system (decision O3): external sign-in methods (LINE Login) only prove who someone is;
 * the API then issues its own short-lived session token, and roles come from org_members (RBAC.md).
 *   JOD_AUTH_SECRET      HS256 key, at least 32 characters; unset = no sessions can be issued or accepted
 *   JOD_SESSION_HOURS    session length, default 12
 */
@Injectable()
export class SessionTokens {
  private readonly key?: Uint8Array;
  readonly ttlSeconds: number;

  constructor() {
    const secret = process.env.JOD_AUTH_SECRET;
    if (secret) {
      if (secret.length < 32) throw new Error('JOD_AUTH_SECRET must be at least 32 characters');
      this.key = new TextEncoder().encode(secret);
    }
    const hours = Number(process.env.JOD_SESSION_HOURS ?? 12);
    this.ttlSeconds = Math.round((Number.isFinite(hours) && hours > 0 && hours <= 24 * 7 ? hours : 12) * 3600);
  }

  get enabled() {
    return !!this.key;
  }

  /** Wall-clock time on purpose (not the injectable Clock): jose checks expiry against real time. */
  async issue(userId: string): Promise<{ token: string; expiresAt: Date }> {
    if (!this.key) throw new Error('JOD_AUTH_SECRET is not set');
    const iat = Math.floor(Date.now() / 1000);
    const exp = iat + this.ttlSeconds;
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer(JOD_ISSUER)
      .setAudience(AUDIENCE)
      .setSubject(userId)
      .setIssuedAt(iat)
      .setExpirationTime(exp)
      .sign(this.key);
    return { token, expiresAt: new Date(exp * 1000) };
  }

  /** Returns the JOD user id, or throws when the signature, issuer, audience or expiry is wrong. */
  async verify(token: string): Promise<{ userId: string; exp: number; iat?: number }> {
    if (!this.key) throw new Error('sessions disabled');
    const { payload } = await jwtVerify(token, this.key, { issuer: JOD_ISSUER, audience: AUDIENCE, algorithms: ['HS256'] });
    if (!payload.sub || !payload.exp) throw new Error('missing sub/exp');
    return { userId: payload.sub, exp: payload.exp, iat: payload.iat };
  }
}
