import { SignJWT } from 'jose';

/**
 * Development-only sign-in for the seeded dev users. Disabled in production and whenever
 * DEV_AUTH_SECRET is unset, unless JOD_DEMO_MODE=yes (deploy/ demo stack, synthetic data only). Real sign-in (OIDC) is pending decision O3 in docs/DECISIONS.md.
 */
const DEV_SUBJECTS = ['dev-owner', 'dev-site-manager', 'dev-integrator', 'dev-other-owner', 'dev-moderator', 'dev-ops', 'dev-admin', 'dev-newcomer'];
// Seeded users already have names; the newcomer is created on first sign-in from this claim.
const NAMES: Record<string, string> = { 'dev-newcomer': 'ผู้ใช้ใหม่ (ตัวอย่าง)' };

export async function POST(req: Request) {
  const secret = process.env.DEV_AUTH_SECRET;
  // `next start` always runs with NODE_ENV=production, so a synthetic-data demo deployment opts in explicitly.
  const demo = process.env.JOD_DEMO_MODE === 'yes';
  if ((process.env.NODE_ENV === 'production' && !demo) || !secret) return new Response('Not found', { status: 404 });
  const { subject } = (await req.json().catch(() => ({}))) as { subject?: string };
  if (!subject || !DEV_SUBJECTS.includes(subject)) return Response.json({ error: 'unknown dev user' }, { status: 400 });
  const token = await new SignJWT(NAMES[subject] ? { name: NAMES[subject] } : {})
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('jod-dev')
    .setAudience('jod-api')
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime('8h')
    .sign(new TextEncoder().encode(secret));
  return Response.json({ token });
}
