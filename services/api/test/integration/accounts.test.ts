import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SmsSender } from '../../src/auth/sms';
import { Db } from '../../src/db/db.service';
import { FakeClock, setup } from './harness';

// Decision D21: e-mail + password accounts; mobile number proven by SMS OTP at sign-up; reset by SMS code.
class FakeSms extends SmsSender {
  sent: { to: string; text: string }[] = [];
  fail = false;
  override get enabled() {
    return true;
  }
  override async send(to: string, text: string) {
    if (this.fail) throw new Error('provider down');
    this.sent.push({ to, text });
  }
  lastCode() {
    return /(\d{6})/.exec(this.sent.at(-1)!.text)![1]!;
  }
}

let app: Awaited<ReturnType<typeof setup>>['app'];
let clock: FakeClock;
let sms: FakeSms;
const http = () => request(app.getHttpServer());
const post = (path: string, body: object) => http().post(`/v1/auth/${path}`).send(body);
const me = (token: string) => http().get('/v1/me').set('Authorization', `Bearer ${token}`);
const nextSlot = () => clock.advance(61_000); // past the 60 s resend wait
let phoneSeq = 1000;
const newPhone = () => `08${String(10000000 + phoneSeq++).slice(-8)}`;

/** Registers and verifies; returns the session and the inputs. */
async function signUp(over: Partial<{ email: string; password: string; phone: string; displayName: string }> = {}) {
  const input = { email: `p${phoneSeq}@example.test`, password: 'parking-2026', displayName: 'ผู้ใช้ทดสอบ', phone: newPhone(), ...over };
  const reg = await post('register', input).expect(202);
  const v = await post('verify-phone', { verificationId: reg.body.verificationId, code: sms.lastCode() }).expect(200);
  nextSlot();
  return { input, session: v.body as { accessToken: string; user: { id: string } } };
}

beforeAll(async () => {
  process.env.JOD_AUTH_SECRET = 'test-only-jod-session-secret-0123456789';
  sms = new FakeSms();
  const s = await setup((b) => b.overrideProvider(SmsSender).useValue(sms));
  app = s.app;
  clock = s.clock;
});
afterAll(async () => {
  await app?.close();
  delete process.env.JOD_AUTH_SECRET;
});

describe('sign-up', () => {
  it('texts a code, gives no session until the number is verified, then signs in', async () => {
    const reg = await post('register', { email: ' Owner@Example.TEST ', password: 'parking-2026', displayName: 'เจ้าของลาน', phone: '081-555-0001' }).expect(202);
    expect(reg.body).toMatchObject({ phoneMasked: '081-xxx-0001', resendAfterSeconds: 60, expiresInSeconds: 300 });
    expect(sms.sent.at(-1)!.to).toBe('+66815550001');
    expect(reg.body.accessToken).toBeUndefined();

    const v = await post('verify-phone', { verificationId: reg.body.verificationId, code: sms.lastCode() }).expect(200);
    expect(v.body.user.displayName).toBe('เจ้าของลาน');
    const who = await me(v.body.accessToken).expect(200);
    expect(who.body.memberships).toEqual([]); // no rights until invited or an org is verified

    // e-mail is case-insensitive and the code is single-use
    expect((await post('verify-phone', { verificationId: reg.body.verificationId, code: sms.lastCode() }).expect(400)).body.code).toBe('INVALID_CODE');
    const login = await post('login', { email: 'owner@example.test', password: 'parking-2026' }).expect(200);
    expect(login.body.session.user.id).toBe(v.body.user.id);
    nextSlot();
  });

  it('validates input', async () => {
    const ok = { email: 'v@example.test', password: 'parking-2026', displayName: 'ก', phone: newPhone() };
    expect((await post('register', { ...ok, email: 'nope' }).expect(400)).body.code).toBe('INVALID_EMAIL');
    expect((await post('register', { ...ok, password: 'short1' }).expect(400)).body.code).toBe('PASSWORD_TOO_SHORT');
    expect((await post('register', { ...ok, password: 'onlyletterslong' }).expect(400)).body.code).toBe('PASSWORD_TOO_WEAK');
    expect((await post('register', { ...ok, phone: '021234567' }).expect(400)).body.code).toBe('INVALID_PHONE');
    expect((await post('register', { ...ok, displayName: '  ' }).expect(400)).body.code).toBe('INVALID_NAME');
  });

  it('refuses a taken e-mail or a number already verified by someone else', async () => {
    const { input } = await signUp();
    expect((await post('register', { ...input, phone: newPhone() }).expect(409)).body.code).toBe('EMAIL_IN_USE');
    expect((await post('register', { ...input, email: 'other@example.test' }).expect(409)).body.code).toBe('PHONE_IN_USE');
  });

  it('an unfinished sign-up can be started over, and signing in sends a fresh code', async () => {
    const input = { email: 'later@example.test', password: 'parking-2026', displayName: 'ทีหลัง', phone: newPhone() };
    await post('register', input).expect(202);
    nextSlot();
    const again = await post('register', { ...input, phone: newPhone() }).expect(202); // typo in the number: redo
    nextSlot();
    const login = await post('login', { email: input.email, password: input.password }).expect(200);
    expect(login.body.session).toBeUndefined();
    expect(login.body.verification.phoneMasked).toBe(again.body.phoneMasked);
    await post('verify-phone', { verificationId: login.body.verification.verificationId, code: sms.lastCode() }).expect(200);
    nextSlot();
  });

  it('codes expire, allow 5 tries, and resends are rate-limited', async () => {
    const reg = await post('register', { email: 'otp@example.test', password: 'parking-2026', displayName: 'otp', phone: newPhone() }).expect(202);
    const code = sms.lastCode();
    const wrong = code === '000000' ? '111111' : '000000';
    expect((await post('otp/resend', { verificationId: reg.body.verificationId }).expect(429)).body.code).toBe('OTP_TOO_SOON');
    for (let i = 0; i < 5; i++) await post('verify-phone', { verificationId: reg.body.verificationId, code: wrong }).expect(400);
    await post('verify-phone', { verificationId: reg.body.verificationId, code }).expect(400); // locked after 5 tries

    nextSlot();
    await post('otp/resend', { verificationId: reg.body.verificationId }).expect(202); // out of tries: a new code is fine
    nextSlot();
    const login = await post('login', { email: 'otp@example.test', password: 'parking-2026' }).expect(200);
    const vid = login.body.verification.verificationId;
    clock.advance(5 * 60_000 + 1);
    await post('verify-phone', { verificationId: vid, code: sms.lastCode() }).expect(400); // expired

    const r3 = await post('otp/resend', { verificationId: vid }).expect(202);
    const r3code = sms.lastCode();
    await post('verify-phone', { verificationId: vid, code: r3code }).expect(400); // the old id stops working
    await post('verify-phone', { verificationId: r3.body.verificationId, code: r3code }).expect(200);
  });

  it('caps texts per number per hour', async () => {
    const phone = newPhone();
    const input = { email: 'cap@example.test', password: 'parking-2026', displayName: 'cap', phone };
    for (let i = 0; i < 5; i++) {
      await post('register', input).expect(202);
      nextSlot();
    }
    expect((await post('register', input).expect(429)).body.code).toBe('OTP_LIMIT');
    clock.advance(3600_000);
  });

  it('an SMS failure is reported and the code is not usable', async () => {
    sms.fail = true;
    try {
      expect((await post('register', { email: 'down@example.test', password: 'parking-2026', displayName: 'd', phone: newPhone() }).expect(503)).body.code).toBe('SMS_FAILED');
    } finally {
      sms.fail = false;
      nextSlot();
    }
  });
});

describe('sign-in', () => {
  it('wrong passwords and unknown e-mails look the same; 10 failures lock the account for 15 minutes', async () => {
    const { input } = await signUp();
    expect((await post('login', { email: input.email, password: 'wrong-pass-1' }).expect(401)).body.code).toBe('INVALID_CREDENTIALS');
    expect((await post('login', { email: 'nobody@example.test', password: 'wrong-pass-1' }).expect(401)).body.code).toBe('INVALID_CREDENTIALS');
    for (let i = 0; i < 9; i++) await post('login', { email: input.email, password: 'wrong-pass-1' }).expect(401);
    expect((await post('login', input).expect(429)).body.code).toBe('ACCOUNT_LOCKED');
    clock.advance(15 * 60_000 + 1);
    await post('login', input).expect(200);
  });

  it('roles granted in JOD apply; a disabled account is refused', async () => {
    const { input, session } = await signUp();
    const db = app.get(Db);
    await db.query(`INSERT INTO org_members (org_id, user_id, role) VALUES ('00000000-0000-4000-8000-000000000002', $1, 'platform_admin')`, [session.user.id]);
    expect((await me(session.accessToken).expect(200)).body.memberships.map((m: { role: string }) => m.role)).toEqual(['platform_admin']);
    await db.query(`UPDATE users SET status = 'disabled' WHERE id = $1`, [session.user.id]);
    expect((await me(session.accessToken).expect(401)).body.code).toBe('ACCOUNT_DISABLED');
    expect((await post('login', input).expect(401)).body.code).toBe('ACCOUNT_DISABLED');
  });
});

describe('password reset', () => {
  it('texts the verified number, sets the new password and ends old sessions', async () => {
    const { input, session } = await signUp();
    const before = sms.sent.length;
    const f = await post('password/forgot', { email: input.email.toUpperCase() }).expect(202);
    expect(sms.sent.length).toBe(before + 1);
    expect(f.body.phoneMasked).toBeUndefined();
    expect((await post('password/reset', { verificationId: f.body.verificationId, code: sms.lastCode(), newPassword: 'short' }).expect(400)).body.code).toBe('PASSWORD_TOO_SHORT');
    await new Promise((r) => setTimeout(r, 1100)); // the new session must be issued in a later second than the old one
    const r = await post('password/reset', { verificationId: f.body.verificationId, code: sms.lastCode(), newPassword: 'new-parking-2027' }).expect(200);
    expect((await me(session.accessToken).expect(401)).body.code).toBe('SESSION_REVOKED');
    await me(r.body.accessToken).expect(200);
    await post('login', input).expect(401);
    await post('login', { email: input.email, password: 'new-parking-2027' }).expect(200);
    nextSlot();
  });

  it('answers the same for unknown e-mails and sends nothing', async () => {
    const before = sms.sent.length;
    const f = await post('password/forgot', { email: 'ghost@example.test' }).expect(202);
    expect(f.body.verificationId).toMatch(/^[0-9a-f-]{36}$/);
    expect(sms.sent.length).toBe(before);
    await post('password/reset', { verificationId: f.body.verificationId, code: '123456', newPassword: 'new-parking-2027' }).expect(400);
  });

  it('a sign-up code cannot reset a password', async () => {
    const reg = await post('register', { email: 'mix@example.test', password: 'parking-2026', displayName: 'mix', phone: newPhone() }).expect(202);
    await post('password/reset', { verificationId: reg.body.verificationId, code: sms.lastCode(), newPassword: 'new-parking-2027' }).expect(400);
    nextSlot();
  });
});
