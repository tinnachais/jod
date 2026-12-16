import { randomBytes } from 'node:crypto';
import { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SEED } from '../../scripts/seed';
import { sign } from '../../src/connect/hmac';
import { DEV_SECRET, FakeClock, setup, TEST_DB } from './harness';

let app: Awaited<ReturnType<typeof setup>>['app'];
let clock: FakeClock;
let db: Client;
const PATH = '/v1/connect/events/availability';
let seq = 100;

beforeAll(async () => {
  ({ app, clock } = await setup());
  db = new Client({ connectionString: TEST_DB });
  await db.connect();
});
afterAll(async () => {
  await db?.end();
  await app?.close();
});
beforeEach(() => {
  seq += 1;
});

function event(p: Record<string, unknown> = {}) {
  return { eventId: `evt-${seq}`, externalStreamId: SEED.streams.B, sequence: seq, observedAt: clock.now().toISOString(),
    capacity: 40, occupied: 30, available: 10, ...p };
}

function post(body: unknown, o: { secret?: string; keyId?: string; nonce?: string; ts?: string; raw?: string } = {}) {
  const raw = o.raw ?? JSON.stringify(body);
  const ts = o.ts ?? clock.now().toISOString().replace(/\.\d+Z$/, 'Z');
  const nonce = o.nonce ?? randomBytes(16).toString('hex');
  return request(app.getHttpServer())
    .post(PATH)
    .set('content-type', 'application/json')
    .set('x-jod-key-id', o.keyId ?? SEED.integration)
    .set('x-jod-timestamp', ts)
    .set('x-jod-nonce', nonce)
    .set('x-jod-signature', sign(o.secret ?? DEV_SECRET, 'POST', PATH, ts, nonce, raw))
    .send(raw);
}

const outboxCount = async () => Number((await db.query('SELECT count(*) FROM outbox')).rows[0].count);
const availabilityB = async () => (await request(app.getHttpServer()).get(`/v1/sites/${SEED.sites.B}/availability`)).body;

describe('POST /v1/connect/events/availability', () => {
  it('accepts a signed event and updates public availability + outbox', async () => {
    const before = await outboxCount();
    const res = await post(event({ available: 25, occupied: 15 })).expect(200);
    expect(res.body).toMatchObject({ eventId: `evt-${seq}`, status: 'accepted' });
    expect(await availabilityB()).toMatchObject({ count: 25, state: 'AVAILABLE' });
    expect(await outboxCount()).toBe(before + 1);
  });

  it('LIVE-01: same event is duplicate, changed body 409, no extra outbox', async () => {
    const ev = event();
    await post(ev).expect(200);
    const before = await outboxCount();
    const dup = await post(ev).expect(200); // fresh nonce, same body
    expect(dup.body.status).toBe('duplicate');
    const conflict = await post({ ...ev, available: 9, occupied: 31 }).expect(409);
    expect(conflict.body.code).toBe('EVENT_CONFLICT');
    expect(await outboxCount()).toBe(before);
  });

  it('older sequence is stored but never replaces latest', async () => {
    await post(event({ available: 7, occupied: 33 })).expect(200);
    const old = await post(event({ eventId: `evt-${seq}-old`, sequence: seq - 50, available: 1, occupied: 39 })).expect(200);
    expect(old.body.status).toBe('older');
    expect((await availabilityB()).count).toBe(7);
  });

  it.each([
    ['future timestamp', { observedAt: '2030-01-01T00:00:00Z' }, 'FUTURE_OBSERVED_AT'],
    ['negative', { available: -1, occupied: 41 }, 'NEGATIVE_COUNT'],
    ['over capacity', { available: 50, occupied: null }, 'OVER_CAPACITY'],
    ['mismatch', { occupied: 1 }, 'COUNT_MISMATCH'],
    ['unknown stream', { externalStreamId: 'nope:all' }, 'UNKNOWN_STREAM'],
  ])('LIVE-02b: rejects %s with 422 and keeps latest', async (_n, patch, code) => {
    const before = (await availabilityB()).count;
    const res = await post(event(patch)).expect(422);
    expect(res.body.code).toBe(code);
    expect((await availabilityB()).count).toBe(before);
  });

  it('rejects bad signature, replayed nonce, clock skew and unknown key with 401', async () => {
    await post(event(), { secret: 'wrong-secret-0123456789' }).expect(401);
    const nonce = randomBytes(16).toString('hex');
    await post(event(), { nonce }).expect(200);
    seq += 1;
    const replay = await post(event(), { nonce }).expect(401);
    expect(replay.body.code).toBe('REPLAYED');
    await post(event(), { ts: new Date(clock.now().getTime() - 400_000).toISOString().replace(/\.\d+Z$/, 'Z') }).expect(401);
    await post(event(), { keyId: '00000000-0000-4000-8000-00000000ffff' }).expect(401);
  });

  it('rejects malformed JSON (body parser, before any processing)', async () => {
    const res = await post(null, { raw: '{"eventId":' }).expect(400);
    expect(res.body).toMatchObject({ code: 'BAD_REQUEST', requestId: expect.any(String) });
  });

  it('rejects oversized bodies', async () => {
    await post(null, { raw: JSON.stringify({ pad: 'x'.repeat(20_000) }) }).expect(413);
  });

  it('OPS-04: disabling the integration stops ingest and hides its latest', async () => {
    await db.query('UPDATE integrations SET enabled = false WHERE id = $1', [SEED.integration]);
    try {
      await post(event()).expect(401);
      expect(await availabilityB()).toMatchObject({ state: 'UNKNOWN', count: null, source: 'NONE' });
    } finally {
      await db.query('UPDATE integrations SET enabled = true WHERE id = $1', [SEED.integration]);
    }
  });

  it('LIVE-02: zero is FULL while fresh, UNKNOWN after TTL', async () => {
    await post(event({ available: 0, occupied: 40 })).expect(200);
    expect(await availabilityB()).toMatchObject({ state: 'FULL', count: 0 });
    const saved = clock.t;
    clock.advance(120_000);
    expect(await availabilityB()).toMatchObject({ state: 'UNKNOWN', count: null });
    clock.t = saved;
  });
});
