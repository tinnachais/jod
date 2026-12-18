import { Injectable, Logger } from '@nestjs/common';
import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { PoolClient } from 'pg';
import { ApiError } from '../common/api-error';
import { Clock } from '../common/clock';
import { Db } from '../db/db.service';
import { burnPasswordCheck, hashPassword, passwordProblem, verifyPassword } from './passwords';
import { maskPhone, normalizeThaiMobile } from './phone';
import { SessionTokens } from './session-tokens';
import { SmsSender } from './sms';

const OTP_TTL_MS = 5 * 60_000;
const OTP_MAX_ATTEMPTS = 5;
const RESEND_AFTER_MS = 60_000;
const MAX_SENDS_PER_HOUR = 5;
const LOCK_AFTER_FAILURES = 10;
const LOCK_MS = 15 * 60_000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Purpose = 'verify_phone' | 'reset_password';

export interface Verification {
  verificationId: string;
  phoneMasked?: string;
  resendAfterSeconds: number;
  expiresInSeconds: number;
}

export interface SessionOut {
  accessToken: string;
  expiresAt: string;
  user: { id: string; displayName: string | null };
}

/**
 * E-mail + password accounts (decision D21). The mobile number is proven once by SMS OTP at sign-up; until then the
 * account cannot get a session. Codes: 6 digits, 5 minutes, 5 tries, HMAC-stored, at most 5 sends per number per hour.
 * Passwords: scrypt; 10 wrong tries lock the account for 15 minutes. Password reset sends a code to the verified number.
 */
@Injectable()
export class AccountsService {
  private readonly log = new Logger('Accounts');

  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly sessions: SessionTokens,
    private readonly sms: SmsSender,
  ) {}

  private ready() {
    if (!this.sessions.enabled) throw ApiError.unavailable('AUTH_NOT_CONFIGURED', 'Sign-in is not configured');
  }
  private smsReady() {
    this.ready();
    if (!this.sms.enabled) throw ApiError.unavailable('SMS_NOT_CONFIGURED', 'SMS is not configured');
  }

  // ---------- sign-up ----------

  async register(input: { email: unknown; password: unknown; displayName: unknown; phone: unknown }): Promise<Verification> {
    this.smsReady();
    const email = normEmail(input.email);
    const password = typeof input.password === 'string' ? input.password : '';
    const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : '';
    const phone = typeof input.phone === 'string' ? normalizeThaiMobile(input.phone) : null;
    if (!email) throw ApiError.badRequest('INVALID_EMAIL', 'A valid e-mail address is required');
    const pw = passwordProblem(password);
    if (pw) throw ApiError.badRequest(pw, 'Password must be 10–128 characters with letters and digits');
    if (!displayName || displayName.length > 80) throw ApiError.badRequest('INVALID_NAME', 'Name is required (max 80 characters)');
    if (!phone) throw ApiError.badRequest('INVALID_PHONE', 'A Thai mobile number is required');

    const hash = await hashPassword(password);
    const userId = await this.db.tx(async (c) => {
      const existing = (
        await c.query<{ user_id: string; verified: boolean }>(
          `SELECT p.user_id, u.phone_verified_at IS NOT NULL AS verified
           FROM password_credentials p JOIN users u ON u.id = p.user_id WHERE p.email = $1 FOR UPDATE OF p`,
          [email],
        )
      ).rows[0];
      if (existing?.verified) throw ApiError.conflict('EMAIL_IN_USE', 'An account with this e-mail already exists');
      // An unfinished sign-up (number never verified) never had a session or roles: start it over.
      if (existing) await c.query(`DELETE FROM users WHERE id = $1`, [existing.user_id]);
      const taken = await c.query(`SELECT 1 FROM users WHERE phone = $1 AND phone_verified_at IS NOT NULL`, [phone]);
      if (taken.rowCount) throw ApiError.conflict('PHONE_IN_USE', 'This mobile number is already used by another account');
      const u = (await c.query<{ id: string }>(`INSERT INTO users (display_name, phone) VALUES ($1, $2) RETURNING id`, [displayName, phone]))
        .rows[0]!;
      await c.query(`INSERT INTO password_credentials (user_id, email, password_hash) VALUES ($1, $2, $3)`, [u.id, email, hash]);
      return u.id;
    });
    return this.sendCode(userId, phone, 'verify_phone', true);
  }

  async verifyPhone(verificationId: unknown, code: unknown): Promise<SessionOut> {
    this.ready();
    const row = await this.consumeCode(verificationId, code, 'verify_phone');
    try {
      await this.db.query(`UPDATE users SET phone_verified_at = $2 WHERE id = $1 AND phone = $3`, [row.user_id, this.clock.now(), row.phone]);
    } catch (e) {
      if ((e as { code?: string }).code === '23505') {
        throw ApiError.conflict('PHONE_IN_USE', 'This mobile number is already used by another account');
      }
      throw e;
    }
    return this.session(row.user_id);
  }

  // ---------- sign-in ----------

  async login(emailIn: unknown, passwordIn: unknown): Promise<{ session: SessionOut } | { verification: Verification }> {
    this.ready();
    const email = normEmail(emailIn);
    const password = typeof passwordIn === 'string' ? passwordIn : '';
    const fail = () => ApiError.unauthorized('INVALID_CREDENTIALS', 'E-mail or password is incorrect');
    if (!email || !password || password.length > 128) throw fail();
    const cred = (
      await this.db.query<{ user_id: string; password_hash: string; locked_until: Date | null; failed_attempts: number }>(
        `SELECT user_id, password_hash, locked_until, failed_attempts FROM password_credentials WHERE email = $1`,
        [email],
      )
    )[0];
    if (!cred) {
      await burnPasswordCheck(password);
      throw fail();
    }
    const now = this.clock.now();
    if (cred.locked_until && cred.locked_until > now) {
      throw ApiError.tooMany('ACCOUNT_LOCKED', 'Too many wrong passwords; try again later', {
        retryAfterSeconds: Math.ceil((cred.locked_until.getTime() - now.getTime()) / 1000),
      });
    }
    if (!(await verifyPassword(password, cred.password_hash))) {
      const n = cred.failed_attempts + 1;
      await this.db.query(
        `UPDATE password_credentials SET failed_attempts = $2, locked_until = $3 WHERE user_id = $1`,
        [cred.user_id, n >= LOCK_AFTER_FAILURES ? 0 : n, n >= LOCK_AFTER_FAILURES ? new Date(now.getTime() + LOCK_MS) : null],
      );
      throw fail();
    }
    await this.db.query(`UPDATE password_credentials SET failed_attempts = 0, locked_until = NULL WHERE user_id = $1`, [cred.user_id]);
    const u = (
      await this.db.query<{ status: string; phone: string | null; verified: boolean }>(
        `SELECT status, phone, phone_verified_at IS NOT NULL AS verified FROM users WHERE id = $1`,
        [cred.user_id],
      )
    )[0]!;
    if (u.status !== 'active') throw ApiError.unauthorized('ACCOUNT_DISABLED', 'Account is not active');
    if (!u.verified) {
      // Sign-up was not finished: send a fresh code to the number given at sign-up.
      this.smsReady();
      return { verification: await this.sendCode(cred.user_id, u.phone!, 'verify_phone', true) };
    }
    return { session: await this.session(cred.user_id) };
  }

  // ---------- codes ----------

  async resend(verificationId: unknown): Promise<Verification> {
    this.smsReady();
    const id = uuidOrNull(verificationId);
    const row = id
      ? (
          await this.db.query<{ user_id: string; phone: string; purpose: Purpose; consumed: boolean }>(
            `SELECT user_id, phone, purpose, consumed_at IS NOT NULL AS consumed FROM phone_otps WHERE id = $1 AND user_id IS NOT NULL`,
            [id],
          )
        )[0]
      : undefined;
    if (!row || row.consumed) throw ApiError.badRequest('INVALID_CODE', 'Code is wrong or has expired');
    return this.sendCode(row.user_id, row.phone, row.purpose, row.purpose === 'verify_phone');
  }

  // ---------- password reset ----------

  /** Always answers the same way, so it does not reveal whether an account exists. */
  async forgotPassword(emailIn: unknown): Promise<Verification> {
    this.smsReady();
    const email = normEmail(emailIn);
    if (!email) throw ApiError.badRequest('INVALID_EMAIL', 'A valid e-mail address is required');
    const u = (
      await this.db.query<{ id: string; phone: string }>(
        `SELECT u.id, u.phone FROM password_credentials p JOIN users u ON u.id = p.user_id
         WHERE p.email = $1 AND u.phone_verified_at IS NOT NULL AND u.status = 'active'`,
        [email],
      )
    )[0];
    const blank = { verificationId: randomUUID(), resendAfterSeconds: RESEND_AFTER_MS / 1000, expiresInSeconds: OTP_TTL_MS / 1000 };
    if (!u) return blank;
    return this.sendCode(u.id, u.phone, 'reset_password', false);
  }

  async resetPassword(verificationId: unknown, code: unknown, newPassword: unknown): Promise<SessionOut> {
    this.ready();
    const password = typeof newPassword === 'string' ? newPassword : '';
    const pw = passwordProblem(password);
    if (pw) throw ApiError.badRequest(pw, 'Password must be 10–128 characters with letters and digits');
    const row = await this.consumeCode(verificationId, code, 'reset_password');
    const hash = await hashPassword(password);
    const validAfter = new Date(Math.floor(Date.now() / 1000) * 1000); // whole seconds, like token iat
    await this.db.tx(async (c) => {
      await c.query(
        `UPDATE password_credentials SET password_hash = $2, failed_attempts = 0, locked_until = NULL, updated_at = now() WHERE user_id = $1`,
        [row.user_id, hash],
      );
      await c.query(`UPDATE users SET tokens_valid_after = $2 WHERE id = $1`, [row.user_id, validAfter]);
    });
    return this.session(row.user_id);
  }

  // ---------- internals ----------

  private async sendCode(userId: string, phone: string, purpose: Purpose, showPhone: boolean): Promise<Verification> {
    const now = this.clock.now();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const id = randomUUID();
    await this.db.tx(async (c: PoolClient) => {
      // Serialise sends per number so the limits below hold under concurrent requests.
      await c.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [phone]);
      const recent = (
        await c.query<{ n: number; last: Date | null }>(
          `SELECT count(*)::int AS n, max(created_at) AS last FROM phone_otps WHERE phone = $1 AND created_at > $2`,
          [phone, new Date(now.getTime() - 3600_000)],
        )
      ).rows[0]!;
      if (recent.last && now.getTime() - recent.last.getTime() < RESEND_AFTER_MS) {
        throw ApiError.tooMany('OTP_TOO_SOON', 'Wait before asking for another code', {
          retryAfterSeconds: Math.ceil((RESEND_AFTER_MS - (now.getTime() - recent.last.getTime())) / 1000),
        });
      }
      if (recent.n >= MAX_SENDS_PER_HOUR) throw ApiError.tooMany('OTP_LIMIT', 'Too many codes for this number; try again later');
      // Earlier codes for the same purpose stop working once a new one is sent.
      await c.query(`UPDATE phone_otps SET consumed_at = $3 WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL`, [userId, purpose, now]);
      await c.query(
        `INSERT INTO phone_otps (id, user_id, phone, purpose, code_hash, created_at, expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [id, userId, phone, purpose, this.codeHash(id, code), now, new Date(now.getTime() + OTP_TTL_MS)],
      );
    });
    try {
      await this.sms.send(phone, `รหัสยืนยัน JOD ของคุณคือ ${code} (ใช้ได้ 5 นาที) ห้ามบอกรหัสนี้กับผู้อื่น`);
    } catch (e) {
      this.log.error(`SMS send failed: ${(e as Error).message}`);
      await this.db.query(`UPDATE phone_otps SET consumed_at = $2 WHERE id = $1`, [id, now]);
      throw ApiError.unavailable('SMS_FAILED', 'Could not send the SMS; try again shortly');
    }
    return {
      verificationId: id,
      ...(showPhone ? { phoneMasked: maskPhone(phone) } : {}),
      resendAfterSeconds: RESEND_AFTER_MS / 1000,
      expiresInSeconds: OTP_TTL_MS / 1000,
    };
  }

  private async consumeCode(verificationId: unknown, codeIn: unknown, purpose: Purpose) {
    const bad = () => ApiError.badRequest('INVALID_CODE', 'Code is wrong or has expired');
    const id = uuidOrNull(verificationId);
    const code = typeof codeIn === 'string' && /^\d{6}$/.test(codeIn.trim()) ? codeIn.trim() : null;
    if (!id || !code) throw bad();
    const now = this.clock.now();
    return this.db.tx(async (c) => {
      const row = (
        await c.query<{ user_id: string; phone: string; code_hash: Buffer; attempts: number; expires_at: Date; consumed_at: Date | null }>(
          `SELECT user_id, phone, code_hash, attempts, expires_at, consumed_at FROM phone_otps WHERE id = $1 AND purpose = $2 AND user_id IS NOT NULL FOR UPDATE`,
          [id, purpose],
        )
      ).rows[0];
      if (!row || row.consumed_at || row.expires_at <= now || row.attempts >= OTP_MAX_ATTEMPTS) throw bad();
      const ok = timingSafeEqual(row.code_hash, this.codeHash(id, code));
      await c.query(`UPDATE phone_otps SET attempts = attempts + 1, consumed_at = $2 WHERE id = $1`, [id, ok ? now : null]);
      return ok ? row : null; // a wrong code still commits its counted attempt; the error is thrown after the commit
    }).then((r) => {
      if (!r) throw bad();
      return r;
    });
  }

  private codeHash(id: string, code: string) {
    return createHmac('sha256', process.env.JOD_AUTH_SECRET!).update(`otp:${id}:${code}`).digest();
  }

  private async session(userId: string): Promise<SessionOut> {
    const u = (await this.db.query<{ display_name: string | null }>(`SELECT display_name FROM users WHERE id = $1`, [userId]))[0]!;
    const s = await this.sessions.issue(userId);
    return { accessToken: s.token, expiresAt: s.expiresAt.toISOString(), user: { id: userId, displayName: u.display_name } };
  }
}

function normEmail(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const e = v.trim().toLowerCase();
  return e.length <= 254 && EMAIL_RE.test(e) ? e : null;
}

function uuidOrNull(v: unknown): string | null {
  return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null;
}
