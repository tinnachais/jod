import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SEED } from '../../scripts/seed';
import { FakeClock, setup } from './harness';

let app: Awaited<ReturnType<typeof setup>>['app'];
let clock: FakeClock;
const http = () => request(app.getHttpServer());
const SIAM = { lat: 13.7456, lng: 100.534 };

beforeAll(async () => ({ app, clock } = await setup()));
afterAll(async () => app?.close());

describe('GET /v1/map (DISC-01)', () => {
  it('returns only published sites in the viewport at street zoom', async () => {
    const res = await http().get('/v1/map').query({ bbox: '100.52,13.73,100.55,13.76', zoom: 16 }).expect(200);
    const ids = res.body.sites.map((s: { id: string }) => s.id).sort();
    expect(ids).toEqual([SEED.sites.A, SEED.sites.B, SEED.sites.C, SEED.sites.D].sort());
    expect(ids).not.toContain(SEED.sites.E_DRAFT);
    expect(res.body.clusters).toEqual([]);
  });
  it('clusters at city zoom', async () => {
    const res = await http().get('/v1/map').query({ bbox: '100.3,13.6,100.8,13.9', zoom: 10 }).expect(200);
    const total = res.body.sites.length + res.body.clusters.reduce((a: number, c: { count: number }) => a + c.count, 0);
    expect(total).toBe(4);
    expect(res.body.clusters.length).toBeGreaterThan(0);
  });
  it.each([
    [{ bbox: '2.3,48.8,2.4,48.9', zoom: 14 }, 'OUT_OF_AREA'],
    [{ bbox: '100,13', zoom: 14 }, 'BBOX_FORMAT'],
    [{ bbox: '100.52,13.73,100.55,13.76' }, 'INVALID_PARAM'],
  ])('rejects bad viewport %j', async (query, code) => {
    const res = await http().get('/v1/map').query(query).expect(400);
    expect(res.body).toMatchObject({ code, requestId: expect.any(String) });
  });
});

describe('GET /v1/sites', () => {
  it('nearby sorted by distance with computed availability', async () => {
    const res = await http().get('/v1/sites').query({ ...SIAM, radiusMeters: 3000 }).expect(200);
    const byName = Object.fromEntries(res.body.items.map((s: { name: string }) => [s.name, s]));
    expect(byName['อาคารจอดรถ ตัวอย่าง A'].availability).toMatchObject({ state: 'AVAILABLE', count: 42, capacity: 320, source: 'LIVE' });
    expect(byName['ลานจอด ตัวอย่าง B'].availability).toMatchObject({ state: 'LIMITED', count: 3 });
    expect(byName['ห้างตัวอย่าง C (P2)'].availability).toMatchObject({ state: 'FULL', count: 0 });
    expect(byName['ลานจอด ตัวอย่าง D'].availability).toMatchObject({ state: 'UNKNOWN', count: null, source: 'NONE' });
    const d = res.body.items.map((s: { distanceMeters: number }) => s.distanceMeters);
    expect(d).toEqual([...d].sort((a, b) => a - b));
  });
  it('search Thai, English and alias (DISC-03), never drafts', async () => {
    for (const q of ['ตัวอย่าง A', 'building a', 'ตึกเอ']) {
      const res = await http().get('/v1/sites').query({ q }).expect(200);
      expect(res.body.items.map((s: { id: string }) => s.id)).toContain(SEED.sites.A);
    }
    const all = await http().get('/v1/sites').query({ q: 'ตัวอย่าง', limit: 100 }).expect(200);
    expect(all.body.items.map((s: { id: string }) => s.id)).not.toContain(SEED.sites.E_DRAFT);
  });
  it('positive filters exclude unknowns (DISC-04)', async () => {
    const ev = await http().get('/v1/sites').query({ ...SIAM, evOnly: true }).expect(200);
    expect(ev.body.items.map((s: { id: string }) => s.id)).toEqual([SEED.sites.A]); // C is 'unknown'
    const avail = await http().get('/v1/sites').query({ ...SIAM, availableOnly: true }).expect(200);
    expect(avail.body.items.map((s: { id: string }) => s.id).sort()).toEqual([SEED.sites.A, SEED.sites.B].sort());
    const cheap = await http().get('/v1/sites').query({ ...SIAM, maxHourlySatang: 2500 }).expect(200);
    expect(cheap.body.items.map((s: { id: string }) => s.id).sort()).toEqual([SEED.sites.A, SEED.sites.C].sort());
  });
  it('price sort puts unknown last (DISC-05)', async () => {
    const res = await http().get('/v1/sites').query({ ...SIAM, sort: 'price' }).expect(200);
    expect(res.body.items.at(-1).id).toBe(SEED.sites.D);
  });
  it('paginates with an opaque cursor', async () => {
    const p1 = await http().get('/v1/sites').query({ ...SIAM, limit: 3 }).expect(200);
    expect(p1.body.items).toHaveLength(3);
    const p2 = await http().get('/v1/sites').query({ ...SIAM, limit: 3, cursor: p1.body.nextCursor }).expect(200);
    expect(p2.body.items).toHaveLength(1);
    expect(p2.body.nextCursor).toBeNull();
    await http().get('/v1/sites').query({ ...SIAM, cursor: 'garbage' }).expect(400);
  });
  it('localizes names and rate labels', async () => {
    const res = await http().get('/v1/sites').query({ q: 'Lot B', locale: 'en' }).expect(200);
    expect(res.body.items[0]).toMatchObject({ name: 'Sample Lot B', rateLabel: '30 THB/hr', baseRateSatang: 3000 });
  });
  it('requires q or location; validates params', async () => {
    await http().get('/v1/sites').expect(400);
    await http().get('/v1/sites').query({ lat: 13.7 }).expect(400);
    await http().get('/v1/sites').query({ ...SIAM, radiusMeters: 999999 }).expect(400);
  });
});

describe('GET /v1/sites/:id', () => {
  it('returns detail with zones, entrances, rates and hours', async () => {
    const res = await http().get(`/v1/sites/${SEED.sites.A}`).expect(200);
    expect(res.body).toMatchObject({ id: SEED.sites.A, operatingState: 'OPEN', timezone: 'Asia/Bangkok' });
    expect(res.body.zoneAvailability.map((z: { name: string; availability: { count: number } }) => [z.name, z.availability.count]))
      .toEqual([['ชั้น 2', 12], ['ชั้น 3', 30]]);
    expect(res.body.entrances).toHaveLength(2);
    expect(res.body.entrances[0]).toMatchObject({ point: { lat: expect.any(Number), lng: expect.any(Number) }, clearanceCm: 210 });
    expect(res.body.rates[0]).toMatchObject({ currency: 'THB', baseAmountSatang: 2000, conditions: 'เหมาวัน 200 บาท' });
    expect(res.body.hours).toHaveLength(7);
  });
  it('hides drafts and malformed ids behind 404', async () => {
    await http().get(`/v1/sites/${SEED.sites.E_DRAFT}`).expect(404);
    await http().get('/v1/sites/not-a-uuid').expect(404);
  });
  it('B is closed at night Bangkok time', async () => {
    const saved = clock.t;
    clock.t = new Date('2026-12-16T16:00:00Z'); // 23:00 Bangkok
    const res = await http().get(`/v1/sites/${SEED.sites.B}`).expect(200);
    expect(res.body.operatingState).toBe('CLOSED');
    clock.t = saved;
  });
});

describe('freshness (LIVE-02)', () => {
  it('after TTL counts become null/UNKNOWN on read', async () => {
    const saved = clock.t;
    clock.advance(121_000);
    const res = await http().get(`/v1/sites/${SEED.sites.B}/availability`).expect(200);
    expect(res.body).toMatchObject({ state: 'UNKNOWN', count: null, source: 'LIVE', reason: 'STALE' });
    expect(res.headers['cache-control']).toBe('no-store');
    clock.t = saved;
  });
});
