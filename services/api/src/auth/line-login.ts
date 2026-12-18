import { Injectable } from '@nestjs/common';
import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify, JWTPayload } from 'jose';

export const LINE_ISSUER = 'https://access.line.me';
const TOKEN_URL = 'https://api.line.me/oauth2/v2.1/token';
const CERTS_URL = 'https://api.line.me/oauth2/v2.1/certs';

export interface LineIdentity {
  subject: string;
  name?: string;
}

/**
 * LINE Login (OAuth 2.0 authorization code + PKCE) — the way people prove who they are to JOD.
 * The portal sends the code here; the channel secret never leaves the API.
 *   LINE_CHANNEL_ID       LINE Login channel id (also the ID token audience)
 *   LINE_CHANNEL_SECRET   channel secret
 *   LINE_REDIRECT_URIS    comma-separated callback URLs this API accepts (must match the channel's settings)
 */
@Injectable()
export class LineLogin {
  private readonly cfg?: { channelId: string; secret: Uint8Array; secretText: string; redirects: Set<string> };
  private jwks?: ReturnType<typeof createRemoteJWKSet>;

  constructor() {
    const channelId = process.env.LINE_CHANNEL_ID;
    const secret = process.env.LINE_CHANNEL_SECRET;
    const redirects = (process.env.LINE_REDIRECT_URIS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    if (channelId && secret && redirects.length) {
      this.cfg = { channelId, secret: new TextEncoder().encode(secret), secretText: secret, redirects: new Set(redirects) };
    }
  }

  get enabled() {
    return !!this.cfg;
  }

  allowsRedirect(uri: string) {
    return !!this.cfg?.redirects.has(uri);
  }

  /** Exchanges the code and verifies the ID token (signature, issuer, audience = channel id, nonce, expiry). */
  async exchange(code: string, codeVerifier: string, redirectUri: string, nonce: string): Promise<LineIdentity> {
    const cfg = this.cfg;
    if (!cfg) throw new Error('LINE Login is not configured');
    const idToken = await this.requestIdToken(
      new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        client_id: cfg.channelId,
        client_secret: cfg.secretText,
        code_verifier: codeVerifier,
      }),
    );
    // Web login ID tokens are HS256 with the channel secret; LINE SDK/LIFF ones are ES256 (LINE's public keys).
    const alg = decodeProtectedHeader(idToken).alg;
    let payload: JWTPayload;
    const opts = { issuer: LINE_ISSUER, audience: cfg.channelId };
    if (alg === 'HS256') {
      payload = (await jwtVerify(idToken, cfg.secret, { ...opts, algorithms: ['HS256'] })).payload;
    } else {
      this.jwks ??= createRemoteJWKSet(new URL(CERTS_URL));
      payload = (await jwtVerify(idToken, this.jwks, { ...opts, algorithms: ['ES256'] })).payload;
    }
    if (payload.nonce !== nonce) throw new Error('nonce mismatch');
    if (!payload.sub || !payload.exp) throw new Error('missing sub/exp');
    return { subject: payload.sub, name: typeof payload.name === 'string' && payload.name ? payload.name : undefined };
  }

  /** The network call to LINE, separate so tests can stand in for it. */
  protected async requestIdToken(form: URLSearchParams): Promise<string> {
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`LINE token endpoint ${res.status}`);
    const body = (await res.json()) as { id_token?: string };
    if (!body.id_token) throw new Error('no id_token (is the openid scope requested?)');
    return body.id_token;
  }
}
