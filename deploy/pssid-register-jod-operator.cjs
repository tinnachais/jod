// Registers the JOD operator portal as an OIDC client in PSS ID (id.pssgroup.app). Idempotent upsert.
// Run inside the pss-id-api container (same method as PSS ID's own client scripts):
//   docker cp deploy/pssid-register-jod-operator.cjs pss-id-api:/app/
//   docker exec -w /app pss-id-api node pssid-register-jod-operator.cjs
// Public client (no secret): PSS ID then requires PKCE S256. No roles, no user changes.
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const CLIENT_ID = 'jod-operator';
const FIELDS = {
  redirectUris: ['https://jod.guru/operator/api/auth/callback'],
  postLogoutRedirectUris: ['https://jod.guru/operator/login'],
  grantTypes: ['authorization_code'],
  responseTypes: ['code'],
  scope: 'openid profile',
  tokenEndpointAuthMethod: 'none',
  isActive: true,
};
(async () => {
  const before = await prisma.oAuthClient.findUnique({ where: { clientId: CLIENT_ID }, select: { id: true } });
  const client = await prisma.oAuthClient.upsert({
    where: { clientId: CLIENT_ID },
    update: FIELDS,
    create: { clientId: CLIENT_ID, clientSecret: null, name: CLIENT_ID, ...FIELDS },
    select: { id: true, clientId: true, name: true, tokenEndpointAuthMethod: true, scope: true, redirectUris: true, postLogoutRedirectUris: true, grantTypes: true },
  });
  const actor = await prisma.user.findFirst({ where: { username: { equals: 'tinnachai', mode: 'insensitive' } }, select: { id: true } });
  await prisma.auditLog.create({ data: {
    actorId: actor ? actor.id : null, actorName: 'Toon (approved in jod chat)',
    action: before ? 'client.update' : 'client.create', target: CLIENT_ID, status: 'success',
    metadata: { clientId: CLIENT_ID, type: 'public+PKCE', app: 'jod.guru operator portal' },
  } });
  console.log('RESULT_JSON=' + JSON.stringify({ created: !before, client }, null, 2));
  await prisma.$disconnect();
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
