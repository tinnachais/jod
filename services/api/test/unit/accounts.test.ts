import { describe, expect, it } from 'vitest';
import { hashPassword, passwordProblem, verifyPassword } from '../../src/auth/passwords';
import { localThai, maskPhone, normalizeThaiMobile } from '../../src/auth/phone';

describe('Thai mobile numbers', () => {
  it.each([
    ['0812345678', '+66812345678'],
    ['081-234-5678', '+66812345678'],
    ['+66 81 234 5678', '+66812345678'],
    ['66912345678', '+66912345678'],
    ['0612345678', '+66612345678'],
  ])('%s → %s', (input, out) => expect(normalizeThaiMobile(input)).toBe(out));

  it.each(['021234567', '081234567', '08123456789', '+15551234567', 'abc', ''])('rejects %s', (input) =>
    expect(normalizeThaiMobile(input)).toBeNull(),
  );

  it('formats for SMS and display', () => {
    expect(localThai('+66812345678')).toBe('0812345678');
    expect(maskPhone('+66812345678')).toBe('081-xxx-5678');
  });
});

describe('passwords', () => {
  it('hashes with a random salt and verifies', async () => {
    const a = await hashPassword('correct horse 42');
    const b = await hashPassword('correct horse 42');
    expect(a).not.toBe(b);
    expect(a.startsWith('scrypt$32768$8$1$')).toBe(true);
    expect(await verifyPassword('correct horse 42', a)).toBe(true);
    expect(await verifyPassword('correct horse 43', a)).toBe(false);
    expect(await verifyPassword('x', 'garbage')).toBe(false);
  });

  it('policy: 10–128 characters with a letter and a digit', () => {
    expect(passwordProblem('short1')).toBe('PASSWORD_TOO_SHORT');
    expect(passwordProblem('a'.repeat(129) + '1')).toBe('PASSWORD_TOO_LONG');
    expect(passwordProblem('onlyletterslong')).toBe('PASSWORD_TOO_WEAK');
    expect(passwordProblem('1234567890')).toBe('PASSWORD_TOO_WEAK');
    expect(passwordProblem('รหัสผ่านไทย2026')).toBeNull();
  });
});
