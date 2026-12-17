import { NextResponse, type NextRequest } from 'next/server';
import { BASE, STATE_COOKIE, discover, oidcConfig, verifyIdToken } from '@/lib/oidc-server';

/**
 * Provider redirect target. Checks state and issuer, exchanges the code (PKCE, no client secret), verifies the
 * ID token, then hands it to the login page in the URL fragment (never sent to a server; the page clears it).
 */
export async function GET(req: NextRequest) {
  const cfg = oidcConfig();
  if (!cfg) return new Response('Not found', { status: 404 });
  const fail = (code: string) => {
    const r = NextResponse.redirect(`${cfg.loginUrl}#error=${encodeURIComponent(code)}`, 303);
    r.cookies.set(STATE_COOKIE, '', { path: `${BASE}/api/auth`, maxAge: 0 });
    return r;
  };

  const q = req.nextUrl.searchParams;
  if (q.get('error')) return fail(q.get('error') === 'access_denied' ? 'access_denied' : 'provider_error');
  let flow: { s: string; n: string; v: string };
  try {
    flow = JSON.parse(req.cookies.get(STATE_COOKIE)?.value ?? '');
  } catch {
    return fail('expired');
  }
  const code = q.get('code');
  if (!code || !flow?.s || q.get('state') !== flow.s) return fail('state_mismatch');

  try {
    const d = await discover(cfg.issuer);
    const iss = q.get('iss');
    if (iss && iss !== d.issuer) return fail('state_mismatch'); // RFC 9207 mix-up defence
    const tr = await fetch(d.token_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: cfg.redirectUri,
        client_id: cfg.clientId,
        code_verifier: flow.v,
      }),
      cache: 'no-store',
    });
    if (!tr.ok) return fail('token_exchange');
    const { id_token: idToken } = (await tr.json()) as { id_token?: string };
    if (!idToken) return fail('token_exchange');
    const who = await verifyIdToken(idToken, d, cfg.clientId, flow.n);
    const frag = new URLSearchParams({ id_token: idToken, name: who.name, exp: String(who.exp) });
    const res = NextResponse.redirect(`${cfg.loginUrl}#${frag.toString()}`, 303);
    res.cookies.set(STATE_COOKIE, '', { path: `${BASE}/api/auth`, maxAge: 0 });
    res.headers.set('Cache-Control', 'no-store');
    res.headers.set('Referrer-Policy', 'no-referrer');
    return res;
  } catch {
    return fail('token_invalid');
  }
}
