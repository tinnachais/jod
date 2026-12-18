import { NextResponse } from 'next/server';
import { BASE, LINE_AUTHORIZE, STATE_COOKIE, lineConfig, newFlow } from '@/lib/line-server';

/** Starts LINE Login: PKCE + state + nonce kept in a short-lived httpOnly cookie, then off to LINE. */
export async function GET() {
  const cfg = lineConfig();
  if (!cfg) {
    // Deployed before the LINE channel is set up: say so on the login page instead of a bare 404.
    const pub = process.env.JOD_PUBLIC_URL?.replace(/\/$/, '');
    return pub ? NextResponse.redirect(`${pub}${BASE}/login#error=not_configured`, 303) : new Response('Not found', { status: 404 });
  }
  const f = newFlow();
  const url = new URL(LINE_AUTHORIZE);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: cfg.channelId,
    redirect_uri: cfg.redirectUri,
    state: f.state,
    scope: 'openid profile',
    nonce: f.nonce,
    code_challenge: f.challenge,
    code_challenge_method: 'S256',
  }).toString();
  const res = NextResponse.redirect(url, 302);
  res.cookies.set(STATE_COOKIE, JSON.stringify({ s: f.state, n: f.nonce, v: f.verifier }), {
    httpOnly: true,
    secure: cfg.publicUrl.startsWith('https://'),
    sameSite: 'lax', // sent on LINE's top-level redirect back to the callback
    path: `${BASE}/api/auth`,
    maxAge: 600,
  });
  return res;
}
