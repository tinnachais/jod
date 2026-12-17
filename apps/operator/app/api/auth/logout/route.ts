import { NextResponse } from 'next/server';
import { discover, oidcConfig } from '@/lib/oidc-server';

/** Ends the provider (PSS ID) session too, then returns to the portal login page. */
export async function GET() {
  const cfg = oidcConfig();
  if (!cfg) return new Response('Not found', { status: 404 });
  try {
    const d = await discover(cfg.issuer);
    if (!d.end_session_endpoint) return NextResponse.redirect(cfg.loginUrl, 303);
    const url = new URL(d.end_session_endpoint);
    url.search = new URLSearchParams({ client_id: cfg.clientId, post_logout_redirect_uri: cfg.loginUrl }).toString();
    return NextResponse.redirect(url, 303);
  } catch {
    return NextResponse.redirect(cfg.loginUrl, 303);
  }
}
