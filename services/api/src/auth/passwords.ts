import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';

/** Password hashing with Node's scrypt (no native dependency). Stored as scrypt$N$r$p$salt$hash (base64url). */
const N = 32768;
const R = 8;
const P = 1;
const KEYLEN = 32;

function scrypt(password: string, salt: Buffer, n: number, r: number, p: number, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(password.normalize('NFKC'), salt, keylen, { N: n, r, p, maxmem: 128 * n * r * 2 }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, N, R, P, KEYLEN);
  return ['scrypt', N, R, P, salt.toString('base64url'), key.toString('base64url')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, salt, hash] = stored.split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64url');
  const key = await scrypt(password, Buffer.from(salt, 'base64url'), Number(n), Number(r), Number(p), expected.length);
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** Spends the same time as a real check, so unknown e-mails are not distinguishable by timing. */
const DUMMY = hashPassword('not-a-real-password-' + randomBytes(8).toString('hex'));
export async function burnPasswordCheck(password: string) {
  await verifyPassword(password, await DUMMY);
}

/** 10–128 characters; at least one letter and one digit. Returns a problem code or null. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < 10) return 'PASSWORD_TOO_SHORT';
  if (pw.length > 128) return 'PASSWORD_TOO_LONG';
  if (!/\p{L}/u.test(pw) || !/\d/.test(pw)) return 'PASSWORD_TOO_WEAK';
  return null;
}
