// Server-only: imported by route handlers under app/api/auth (uses node:crypto).
import { createHash, randomBytes } from 'node:crypto';

/**
 * LINE Login for the portal (authorization code + PKCE). The browser goes to LINE; LINE redirects back to
 * /api/auth/callback, which hands the code to the JOD API (POST /auth/line). The API holds the channel secret,
 * verifies LINE's ID token and returns a JOD session token. Configured at runtime:
 *   LINE_CHANNEL_ID     LINE Login channel id (public)
 *   JOD_PUBLIC_URL      public origin of the portal, e.g. https://jod.guru (the callback URL is built from it)
 *   JOD_API_INTERNAL    API base URL reachable from this server, e.g. http://api:3000/v1
 */
export const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
export const STATE_COOKIE = 'jod_signin';
export const LINE_AUTHORIZE = 'https://access.line.me/oauth2/v2.1/authorize';

export function lineConfig() {
  const channelId = process.env.LINE_CHANNEL_ID;
  const publicUrl = process.env.JOD_PUBLIC_URL?.replace(/\/$/, '');
  const api = (process.env.JOD_API_INTERNAL ?? process.env.NEXT_PUBLIC_JOD_API)?.replace(/\/$/, '');
  if (!channelId || !publicUrl || !api) return null;
  return {
    channelId,
    publicUrl,
    api,
    redirectUri: `${publicUrl}${BASE}/api/auth/callback`,
    loginUrl: `${publicUrl}${BASE}/login`,
  };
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
