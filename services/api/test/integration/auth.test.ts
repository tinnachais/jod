import { SignJWT } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LineLogin } from '../../src/auth/line-login';
import { Db } from '../../src/db/db.service';
import { setup } from './harness';

// Decision O3: JOD's own accounts, signed in with LINE Login; the API issues JOD session tokens.
const CHANNEL = '2000000001';
const LINE_SECRET = 'test-line-channel-secret-0123456789';
const REDIRECT = 'https://jod.test/operator/api/auth/callback';

/** Stands in for LINE's token endpoint: returns an ID token shaped like a LINE web-login one. */
class FakeLine extends LineLogin {
  next: { sub: string; name?: string; nonce: string; aud?: string; secret?: string } = { sub: 'U1', nonce: 'n' };
  lastForm?: URLSearchParams;
  protected override async requestIdToken(form: URLSearchParams) {
    this.lastForm = form;
    const n = this.next;
    return new SignJWT({ nonce: n.nonce, ...(n.name ? { name: n.name } : {}) })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer('https://access.line.me')
      .setAudience(n.aud ?? CHANNEL)
      .setSubject(n.sub)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(n.secret ?? LINE_SECRET));
  }
}

let app: Awaited<ReturnType<typeof setup>>['app'];
let line: FakeLine;
const http = () => request(app.getHttpServer());
const signIn = (b: object = {}) =>
  http().post('/v1/auth/line').send({ code: 'c0de', codeVerifier: 'v'.repeat(43), redirectUri: REDIRECT, nonce: 'n-1', ...b });
const me = (token: string) => http().get('/v1/me').set('Authorization', `Bearer ${token}`);

beforeAll(async () => {
  process.env.JOD_AUTH_SECRET = 'test-only-jod-session-secret-0123456789';
  process.env.LINE_CHANNEL_ID = CHANNEL;
  process.env.LINE_CHANNEL_SECRET = LINE_SECRET;
  process.env.LINE_REDIRECT_URIS = `${REDIRECT}, https://other.test/cb`;
  line = new FakeLine();
  app = (await setup((b) => b.overrideProvider(LineLogin).useValue(line))).app;
});
afterAll(async () => {
  await app?.close();
  for (const k of ['JOD_AUTH_SECRET', 'LINE_CHANNEL_ID', 'LINE_CHANNEL_SECRET', 'LINE_REDIRECT_URIS']) delete process.env[k];
});
beforeEach(() => {
  line.next = { sub: 'U-first', name: 'สมชาย', nonce: 'n-1' };
});

describe('LINE sign-in', () => {
  it('first sign-in creates an account with no roles and returns a working JOD session', async () => {
    const res = await signIn().expect(200);
    expect(res.body.user.displayName).toBe('สมชาย');
    expect(new Date(res.body.expiresAt).getTime()).toBeGreaterThan(Date.now() + 11 * 3600_000);
    expect(line.lastForm?.get('client_secret')).toBe(LINE_SECRET);
    expect(line.lastForm?.get('code_verifier')).toBe('v'.repeat(43));
    expect(line.lastForm?.get('redirect_uri')).toBe(REDIRECT);
    const who = await me(res.body.accessToken).expect(200);
    expect(who.body.id).toBe(res.body.user.id);
    expect(who.body.memberships).toEqual([]);
  });

  it('the same LINE account always maps to the same JOD account', async () => {
    const a = await signIn().expect(200);
    const b = await signIn().expect(200);
    expect(b.body.user.id).toBe(a.body.user.id);
    line.next = { sub: 'U-second', nonce: 'n-1' };
    const c = await signIn().expect(200);
    expect(c.body.user.id).not.toBe(a.body.user.id);
  });

  it('roles granted in JOD apply to the LINE-signed-in account', async () => {
    line.next = { sub: 'U-admin', name: 'แอดมิน', nonce: 'n-1' };
    const res = await signIn().expect(200);
    await app.get(Db).query(
      `INSERT INTO org_members (org_id, user_id, role) VALUES ('00000000-0000-4000-8000-000000000002', $1, 'platform_admin')`,
      [res.body.user.id],
    );
    const who = await me(res.body.accessToken).expect(200);
    expect(who.body.memberships.map((m: { role: string }) => m.role)).toEqual(['platform_admin']);
  });

  it('refuses a mismatched nonce, a token for another channel, or a forged signature', async () => {
    line.next = { sub: 'U-x', nonce: 'other' };
    expect((await signIn().expect(401)).body.code).toBe('SIGN_IN_FAILED');
    line.next = { sub: 'U-x', nonce: 'n-1', aud: '9999' };
    await signIn().expect(401);
    line.next = { sub: 'U-x', nonce: 'n-1', secret: 'not-the-channel-secret-000000000' };
    await signIn().expect(401);
  });

  it('refuses an unregistered redirect URI and incomplete requests', async () => {
    expect((await signIn({ redirectUri: 'https://evil.test/cb' }).expect(400)).body.code).toBe('REDIRECT_NOT_ALLOWED');
    await signIn({ nonce: '' }).expect(400);
    await http().post('/v1/auth/line').send({}).expect(400);
  });

  it('a disabled account cannot sign in or keep using its session', async () => {
    line.next = { sub: 'U-disabled', nonce: 'n-1' };
    const res = await signIn().expect(200);
    await app.get(Db).query(`UPDATE users SET status = 'disabled' WHERE id = $1`, [res.body.user.id]);
    expect((await me(res.body.accessToken).expect(401)).body.code).toBe('ACCOUNT_DISABLED');
    expect((await signIn().expect(401)).body.code).toBe('ACCOUNT_DISABLED');
  });
});

describe('JOD session tokens', () => {
  it('rejects tampered tokens and tokens signed with another key', async () => {
    const { accessToken } = (await signIn().expect(200)).body as { accessToken: string };
    const [h, p, s] = accessToken.split('.');
    await me(`${h}.${p}.${s!.slice(0, -2)}AA`).expect(401);
    const forged = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('jod')
      .setAudience('jod-api')
      .setSubject((await me(accessToken).expect(200)).body.id)
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('some-other-secret-0123456789-abcdef'));
    await me(forged).expect(401);
  });

  it('a session for an account that does not exist is refused', async () => {
    const t = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('jod')
      .setAudience('jod-api')
      .setSubject('00000000-0000-4000-8000-0000000000ff')
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(process.env.JOD_AUTH_SECRET!));
    await me(t).expect(401);
  });
});
