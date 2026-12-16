import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * JOD Connect request signing (docs/handoff/API.md "Connect contract").
 * String to sign: METHOD \n canonical path \n timestamp \n nonce \n lowercase hex sha256(raw body)
 * Signature: lowercase hex HMAC-SHA256(secret, stringToSign).
 */

export const MAX_CLOCK_SKEW_MS = 300_000;

export function sha256Hex(body: Buffer | string): string {
  return createHash('sha256').update(body).digest('hex');
}

export function stringToSign(method: string, path: string, timestamp: string, nonce: string, body: Buffer | string) {
  return [method.toUpperCase(), path, timestamp, nonce, sha256Hex(body)].join('\n');
}

export function sign(secret: string, method: string, path: string, timestamp: string, nonce: string, body: Buffer | string) {
  return createHmac('sha256', secret).update(stringToSign(method, path, timestamp, nonce, body)).digest('hex');
}

export function signatureMatches(expectedHex: string, providedHex: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(providedHex)) return false;
  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(providedHex.toLowerCase(), 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Timestamp must be RFC3339 UTC and within ±300 s of server time. */
export function timestampAcceptable(ts: string, now: Date): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(ts)) return false;
  const t = Date.parse(ts);
  return Number.isFinite(t) && Math.abs(now.getTime() - t) <= MAX_CLOCK_SKEW_MS;
}

/**
 * Bounded-TTL nonce replay cache. In-memory for a single API instance; replace with Redis
 * (SET NX PX) before running more than one replica.
 */
export class NonceCache {
  private readonly seen = new Map<string, number>();
  constructor(
    private readonly ttlMs = MAX_CLOCK_SKEW_MS * 2,
    private readonly maxEntries = 100_000,
  ) {}

  /** Returns true the first time a (keyId, nonce) is seen within the TTL. */
  claim(keyId: string, nonce: string, now = Date.now()): boolean {
    this.evict(now);
    const k = `${keyId}:${nonce}`;
    if (this.seen.has(k)) return false;
    if (this.seen.size >= this.maxEntries) return false; // fail closed under flood
    this.seen.set(k, now + this.ttlMs);
    return true;
  }

  private evict(now: number) {
    for (const [k, exp] of this.seen) {
      if (exp > now) break; // Map preserves insertion order ≈ expiry order
      this.seen.delete(k);
    }
  }
}
