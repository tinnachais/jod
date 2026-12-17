// Server-only: imported by route handlers under app/api/auth (uses node:crypto).
import { createHash, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';

/**
 * OIDC sign-in (authorization code + PKCE, public client) against an external provider — PSS ID on jod.guru.
 * The code is exchanged server-side; the browser receives only the verified ID token, which the JOD API accepts
 * (OIDC_ISSUER / OIDC_AUDIENCE = this client id). Configured at runtime:
 *   OIDC_ISSUER        e.g. https://id.pssgroup.app/oidc
 *   OIDC_CLIENT_ID     e.g. jod-operator
 *   JOD_PUBLIC_URL     public origin of the portal, e.g. https://jod.guru (redirect URIs are built from it)
 */
export const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
export const STATE_COOKIE = 'jod_oidc';

export function oidcConfig() {
  const issuer = process.env.OIDC_ISSUER;
  const clientId = process.env.OIDC_CLIENT_ID;
  const publicUrl = process.env.JOD_PUBLIC_URL?.replace(/\/$/, '');
  if (!issuer || !clientId || !publicUrl) return null;
  return {
    issuer,
    clientId,
    publicUrl,
    redirectUri: `${publicUrl}${BASE}/api/auth/callback`,
    loginUrl: `${publicUrl}${BASE}/login`,
  };
}

interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  end_session_endpoint?: string;
}

let discovery: Promise<Discovery> | null = null;
let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

export function discover(issuer: string): Promise<Discovery> {
  discovery ??= fetch(`${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`, { cache: 'no-store' })
    .then((r) => {
      if (!r.ok) throw new Error(`discovery ${r.status}`);
      return r.json() as Promise<Discovery>;
    })
    .then((d) => {
      if (d.issuer !== issuer) throw new Error('discovery issuer mismatch');
      return d;
    })
    .catch((e) => {
      discovery = null; // retry on the next request
      throw e;
    });
  return discovery;
}

const b64url = (b: Buffer) => b.toString('base64url');

export function newFlow() {
  const verifier = b64url(randomBytes(32));
  return {
    state: b64url(randomBytes(16)),
    nonce: b64url(randomBytes(16)),
    verifier,
    challenge: b64url(createHash('sha256').update(verifier).digest()),
  };
}

/** Verifies the ID token from the token endpoint: signature (provider JWKS), issuer, audience, nonce, expiry. */
export async function verifyIdToken(idToken: string, d: Discovery, clientId: string, nonce: string) {
  jwks ??= createRemoteJWKSet(new URL(d.jwks_uri));
  const { payload } = await jwtVerify(idToken, jwks, { issuer: d.issuer, audience: clientId, algorithms: ['RS256', 'ES256'] });
  if (payload.nonce !== nonce) throw new Error('nonce mismatch');
  if (!payload.sub || !payload.exp) throw new Error('missing sub/exp');
  const name = [payload.name, payload.preferred_username].find((v): v is string => typeof v === 'string' && v.length > 0);
  return { name: name ?? 'ผู้ใช้ PSS ID', exp: payload.exp };
}
