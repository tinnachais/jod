import { NextResponse, type NextRequest } from 'next/server';
import { BASE, STATE_COOKIE, lineConfig } from '@/lib/line-server';

/**
 * LINE's redirect target. Checks state, then lets the JOD API exchange the code (it holds the channel secret and
 * verifies LINE's ID token). The JOD session token goes to the login page in the URL fragment (never sent to a
 * server; the page stores it and clears the URL).
 */
export async function GET(req: NextRequest) {
  const cfg = lineConfig();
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

  let r: Response;
  try {
    r = await fetch(`${cfg.api}/auth/line`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, codeVerifier: flow.v, redirectUri: cfg.redirectUri, nonce: flow.n }),
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return fail('provider_unavailable');
  }
  if (!r.ok) {
    const body = (await r.json().catch(() => ({}))) as { code?: string };
    return fail(body.code === 'ACCOUNT_DISABLED' ? 'account_disabled' : 'token_invalid');
  }
  const s = (await r.json()) as { accessToken: string; expiresAt: string; user: { displayName: string | null } };
  const frag = new URLSearchParams({ token: s.accessToken, name: s.user.displayName ?? 'ผู้ใช้ LINE', exp: s.expiresAt });
  const res = NextResponse.redirect(`${cfg.loginUrl}#${frag.toString()}`, 303);
  res.cookies.set(STATE_COOKIE, '', { path: `${BASE}/api/auth`, maxAge: 0 });
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('Referrer-Policy', 'no-referrer');
  return res;
}
