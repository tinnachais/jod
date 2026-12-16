/**
 * Dev-only synthetic partner: signs and posts availability events to a local API every 30 s, so the
 * seeded sites stay "live". Never point this at a shared or production environment.
 *   JOD_API=http://localhost:3000 JOD_DEV_CONNECT_SECRET=... node -r @swc-node/register scripts/simulate-feed.ts
 */
import { randomBytes } from 'node:crypto';
import { sign } from '../src/connect/hmac';
import { SEED } from './seed';

const api = process.env.JOD_API ?? 'http://localhost:3000';
const secret = process.env.JOD_DEV_CONNECT_SECRET;
if (!secret) throw new Error('JOD_DEV_CONNECT_SECRET is not set');
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(api)) throw new Error('simulate-feed only targets localhost');

const streams = [
  { id: SEED.streams.A2, cap: 120, avail: 12 },
  { id: SEED.streams.A3, cap: 200, avail: 30 },
  { id: SEED.streams.B, cap: 40, avail: 3 },
  { id: SEED.streams.C, cap: 80, avail: 0 },
];
let seq = Math.floor(Date.now() / 1000);

async function tick() {
  seq += 1;
  for (const s of streams) {
    s.avail = Math.max(0, Math.min(s.cap, s.avail + Math.round((Math.random() - 0.5) * Math.max(2, s.cap * 0.05))));
    const body = JSON.stringify({
      eventId: `sim-${s.id}-${seq}`, externalStreamId: s.id, sequence: seq, observedAt: new Date().toISOString(),
      capacity: s.cap, occupied: s.cap - s.avail, available: s.avail,
    });
    const path = '/v1/connect/events/availability';
    const ts = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const nonce = randomBytes(16).toString('hex');
    const res = await fetch(api + path, {
      method: 'POST', body,
      headers: { 'content-type': 'application/json', 'x-jod-key-id': SEED.integration, 'x-jod-timestamp': ts, 'x-jod-nonce': nonce,
        'x-jod-signature': sign(secret!, 'POST', path, ts, nonce, body) },
    });
    console.log(s.id, s.avail, res.status, await res.text());
  }
}

void tick();
setInterval(() => void tick(), 30_000);
