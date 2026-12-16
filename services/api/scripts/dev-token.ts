/**
 * Dev-only: mint a short-lived bearer token for a seeded dev user (issuer "jod-dev").
 *   DEV_AUTH_SECRET=... node -r @swc-node/register scripts/dev-token.ts dev-owner
 * The API accepts these only when DEV_AUTH_SECRET is set and NODE_ENV is not production.
 */
import { SignJWT } from 'jose';

export async function devToken(subject: string, secret: string, ttlSeconds = 8 * 3600, name?: string) {
  return new SignJWT(name ? { name } : {})
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('jod-dev')
    .setAudience('jod-api')
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(new TextEncoder().encode(secret));
}

if (require.main === module) {
  const secret = process.env.DEV_AUTH_SECRET;
  const sub = process.argv[2];
  if (!secret || !sub) {
    console.error('usage: DEV_AUTH_SECRET=... dev-token.ts <subject>');
    process.exit(1);
  }
  devToken(sub, secret).then((t) => console.log(t));
}
