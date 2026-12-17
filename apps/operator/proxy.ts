import { timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Optional HTTP Basic gate for the whole portal, used by the jod.guru demo stack (deploy/) while dev sign-in
 * is enabled. Set JOD_PORTAL_BASIC_AUTH="user:password"; unset means no gate (local dev, CI).
 * The API (/v1, a separate service) is not behind this gate.
 */
export function proxy(request: NextRequest) {
  const expected = process.env.JOD_PORTAL_BASIC_AUTH;
  if (!expected) return NextResponse.next();
  const header = request.headers.get('authorization') ?? '';
  const given = header.startsWith('Basic ') ? Buffer.from(header.slice(6), 'base64').toString('utf8') : '';
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length === b.length && timingSafeEqual(a, b)) return NextResponse.next();
  return new NextResponse('Authentication required', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="JOD operator (demo)", charset="UTF-8"' },
  });
}
