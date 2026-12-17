import { NextResponse } from 'next/server';
import { BASE, STATE_COOKIE, discover, newFlow, oidcConfig } from '@/lib/oidc-server';

/** Starts PSS ID sign-in: PKCE + state + nonce kept in a short-lived httpOnly cookie, then off to the provider. */
export async function GET() {
  const cfg = oidcConfig();
  if (!cfg) return new Response('Not found', { status: 404 });
  let d;
  try {
    d = await discover(cfg.issuer);
  } catch {
    return NextResponse.redirect(`${cfg.loginUrl}#error=provider_unavailable`, 303);
  }
  const f = newFlow();
  const url = new URL(d.authorization_endpoint);
  url.search = new URLSearchParams({
    client_id: cfg.clientId,
    response_type: 'code',
    scope: 'openid profile',
    redirect_uri: cfg.redirectUri,
    state: f.state,
    nonce: f.nonce,
    code_challenge: f.challenge,
    code_challenge_method: 'S256',
  }).toString();
  const res = NextResponse.redirect(url, 302);
  res.cookies.set(STATE_COOKIE, JSON.stringify({ s: f.state, n: f.nonce, v: f.verifier }), {
    httpOnly: true,
    secure: cfg.publicUrl.startsWith('https://'),
    sameSite: 'lax', // sent on the provider's top-level redirect back to the callback
    path: `${BASE}/api/auth`,
    maxAge: 600,
  });
  return res;
}
