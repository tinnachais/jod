/**
 * Synthetic development/test data. Every name says "ตัวอย่าง" (sample); nothing here is a real site,
 * operator or live feed. Wipes Phase 1 tables first, so it refuses to run with NODE_ENV=production.
 */
import { Client } from 'pg';

export const SEED = {
  operatorOrg: '00000000-0000-4000-8000-000000000001',
  platformOrg: '00000000-0000-4000-8000-000000000002',
  seedUser: '00000000-0000-4000-8000-000000000010',
  otherOrg: '00000000-0000-4000-8000-000000000003',
  /** Dev users; sign in locally with scripts/dev-token.ts <subject>. */
  users: {
    owner: { id: '00000000-0000-4000-8000-000000000011', sub: 'dev-owner', name: 'เจ้าของ (ตัวอย่าง)' },
    siteManager: { id: '00000000-0000-4000-8000-000000000012', sub: 'dev-site-manager', name: 'ผู้จัดการลาน B (ตัวอย่าง)' },
    integrator: { id: '00000000-0000-4000-8000-000000000013', sub: 'dev-integrator', name: 'ผู้เชื่อมระบบ (ตัวอย่าง)' },
    otherOwner: { id: '00000000-0000-4000-8000-000000000014', sub: 'dev-other-owner', name: 'เจ้าของอีกองค์กร (ตัวอย่าง)' },
    moderator: { id: '00000000-0000-4000-8000-000000000015', sub: 'dev-moderator', name: 'ผู้ตรวจ (ตัวอย่าง)' },
    ops: { id: '00000000-0000-4000-8000-000000000016', sub: 'dev-ops', name: 'ฝ่ายปฏิบัติการ (ตัวอย่าง)' },
    admin: { id: '00000000-0000-4000-8000-000000000017', sub: 'dev-admin', name: 'ผู้ดูแลแพลตฟอร์ม (ตัวอย่าง)' },
  },
  integration: '00000000-0000-4000-8000-000000000100',
  manualIntegration: '00000000-0000-4000-8000-000000000101',
  sites: {
    A: '0c1304b3-28e3-4fd0-98da-8b7cdcfb4856',
    B: '1d2a5f10-6a43-4c5e-9a1e-2b6f8f9e0b01',
    C: '2e3b6021-7b54-4d6f-8b2f-3c7091af1c02',
    D: '3f4c7132-8c65-4e70-9c30-4d81a2b02d03',
    E_DRAFT: '4a5d8243-9d76-4f81-8d41-5e92b3c13e04',
    F_OTHER_ORG: '7d80b576-c0a9-42b4-9074-81c5e6f46107',
  },
  zones: { A2: '5b6e9354-ae87-4092-9e52-6fa3c4d24f05', A3: '6c7fa465-bf98-41a3-8f63-70b4d5e35006' },
  streams: { A2: 'demo-site-a:floor-2', A3: 'demo-site-a:floor-3', B: 'demo-site-b:all', C: 'demo-site-c:all' },
};

const TABLES = [
  'phone_otps', 'password_credentials', 'org_invitations', 'outbox', 'audit_log', 'availability_latest', 'provider_events', 'source_mappings', 'integrations', 'reports', 'favorites',
  'media', 'claims', 'rate_plans', 'closures', 'operation_hours', 'entrances', 'member_sites', 'site_versions', 'zones', 'sites',
  'org_members', 'organizations', 'privacy_requests', 'identities', 'users', 'idempotency_keys',
];

export async function seed(url: string, now = new Date(), opts: { withReadings?: boolean } = {}) {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to seed production');
  const c = new Client({ connectionString: url });
  await c.connect();
  const S = SEED;
  const q = (sql: string, p: unknown[] = []) => c.query(sql, p);
  try {
    await q('BEGIN');
    await q(`TRUNCATE ${TABLES.join(', ')} CASCADE`);
    await q(`INSERT INTO users (id, display_name) VALUES ($1, 'Seed (synthetic)')`, [S.seedUser]);
    await q(`INSERT INTO organizations (id, name, kind, status) VALUES
      ($1, 'ผู้ให้บริการตัวอย่าง (synthetic)', 'operator', 'verified'), ($2, 'JOD Platform', 'platform', 'verified')`,
      [S.operatorOrg, S.platformOrg]);

    await q(`INSERT INTO organizations (id, name, kind, status) VALUES ($1, 'ผู้ให้บริการตัวอย่าง 2 (synthetic)', 'operator', 'verified')`,
      [S.otherOrg]);
    for (const u of Object.values(S.users)) {
      await q(`INSERT INTO users (id, display_name) VALUES ($1,$2)`, [u.id, u.name]);
      await q(`INSERT INTO identities (user_id, issuer, subject) VALUES ($1,'jod-dev',$2)`, [u.id, u.sub]);
    }
    const member = async (orgId: string, userId: string, role: string, siteIds: string[] = []) => {
      const m = (await q(`INSERT INTO org_members (org_id, user_id, role) VALUES ($1,$2,$3) RETURNING id`, [orgId, userId, role])).rows[0];
      for (const sid of siteIds) await q(`INSERT INTO member_sites (member_id, site_id) VALUES ($1,$2)`, [m.id, sid]);
    };

    const site = (id: string, slug: string, th: string, en: string, addrTh: string, lng: number, lat: number, opts: {
      mode?: 'site' | 'zones'; lifecycle?: string; amenities?: object; aliases?: string[]; type?: string;
    } = {}) =>
      q(`INSERT INTO sites (id, org_id, slug, name_th, name_en, address_th, address_en, province, district, point, site_type,
           lifecycle, public_version, amenities, vehicle_rules, aggregate_mode, aliases)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'กรุงเทพมหานคร','ปทุมวัน', ST_SetSRID(ST_MakePoint($8,$9),4326)::geography, $10,
           $11, 1, $12, $13, $14, $15)`,
        [id, S.operatorOrg, slug, th, en, addrTh, `${en} (sample address)`, lng, lat, opts.type ?? 'multi_storey',
          opts.lifecycle ?? 'published', opts.amenities ?? {}, { car: 'yes', motorcycle: 'no' }, opts.mode ?? 'site', opts.aliases ?? []]);

    await site(S.sites.A, 'demo-site-a', 'อาคารจอดรถ ตัวอย่าง A', 'Sample Parking Building A', 'ถ.ตัวอย่าง ปทุมวัน', 100.5326, 13.7462,
      { mode: 'zones', amenities: { ev: 'yes', accessible: 'yes', covered: 'yes' }, aliases: ['ตึกเอ', 'Building A'] });
    await site(S.sites.B, 'demo-site-b', 'ลานจอด ตัวอย่าง B', 'Sample Lot B', 'ซอยตัวอย่าง 3 ปทุมวัน', 100.5291, 13.7448,
      { type: 'surface', amenities: { ev: 'no', accessible: 'unknown' } });
    await site(S.sites.C, 'demo-site-c', 'ห้างตัวอย่าง C (P2)', 'Sample Mall C (P2)', 'ถ.พระราม 1 ปทุมวัน', 100.5372, 13.7469,
      { type: 'mall', amenities: { ev: 'unknown', accessible: 'yes' } });
    await site(S.sites.D, 'demo-site-d', 'ลานจอด ตัวอย่าง D', 'Sample Lot D', 'ถ.ตัวอย่าง ปทุมวัน', 100.5402, 13.7391, { type: 'surface' });
    await site(S.sites.F_OTHER_ORG, 'demo-site-f', 'ลานจอด ตัวอย่าง F (อีกองค์กร)', 'Sample Lot F (other org)', 'เชียงใหม่ (ตัวอย่าง)',
      98.9853, 18.7883, { type: 'surface' });
    await q(`UPDATE sites SET org_id = $1 WHERE id = $2`, [S.otherOrg, S.sites.F_OTHER_ORG]);
    await site(S.sites.E_DRAFT, 'demo-site-e-draft', 'ลานจอด ตัวอย่าง E (ร่าง)', 'Sample Lot E (draft)', 'ปทุมวัน', 100.5330, 13.7450,
      { lifecycle: 'draft' });

    const U = S.users;
    await member(S.operatorOrg, U.owner.id, 'owner');
    await member(S.operatorOrg, U.siteManager.id, 'site_manager', [S.sites.B]);
    await member(S.operatorOrg, U.integrator.id, 'integration_engineer', [S.sites.A]);
    await member(S.otherOrg, U.otherOwner.id, 'owner');
    await member(S.platformOrg, U.moderator.id, 'moderator');
    await member(S.platformOrg, U.ops.id, 'platform_ops');
    await member(S.platformOrg, U.admin.id, 'platform_admin');

    await q(`INSERT INTO zones (id, site_id, name_th, name_en, kind, countable, nominal_capacity) VALUES
      ($1,$3,'ชั้น 2','Level 2','floor',true,120), ($2,$3,'ชั้น 3','Level 3','floor',true,200)`, [S.zones.A2, S.zones.A3, S.sites.A]);

    await q(`INSERT INTO entrances (site_id, name_th, name_en, point, direction, clearance_cm, notes) VALUES
      ($1,'ทางเข้า ถ.พระราม 1','Rama 1 Rd entrance', ST_SetSRID(ST_MakePoint(100.5321,13.7466),4326)::geography,'both',210,NULL),
      ($1,'ทางเข้า ซอยตัวอย่าง 3','Soi 3 entrance', ST_SetSRID(ST_MakePoint(100.5331,13.7455),4326)::geography,'entry',210,'06:00–24:00'),
      ($2,'ทางเข้าหลัก','Main entrance', ST_SetSRID(ST_MakePoint(100.5293,13.7446),4326)::geography,'both',NULL,NULL),
      ($3,'ทางเข้า P2','P2 entrance', ST_SetSRID(ST_MakePoint(100.5369,13.7472),4326)::geography,'both',200,NULL)`,
      [S.sites.A, S.sites.B, S.sites.C]);

    // Hours: A and C 24h; B 06:00–22:00 daily; D none (UNKNOWN).
    for (const d of [0, 1, 2, 3, 4, 5, 6]) {
      await q(`INSERT INTO operation_hours (site_id, weekday, opens_at, closes_at, is_24h) VALUES ($1,$2,'00:00','00:00',true),($3,$2,'00:00','00:00',true)`,
        [S.sites.A, d, S.sites.C]);
      await q(`INSERT INTO operation_hours (site_id, weekday, opens_at, closes_at) VALUES ($1,$2,'06:00','22:00')`, [S.sites.B, d]);
    }

    const from = '2026-01-01T00:00:00Z';
    await q(`INSERT INTO rate_plans (site_id, vehicle_type, label_th, label_en, base_amount_satang, rate_unit, effective_from, rules) VALUES
      ($1,'car','รถยนต์ รายชั่วโมง','Car hourly',2000,'hour',$4,'{"conditions_th":"เหมาวัน 200 บาท","conditions_en":"Daily cap 200 THB"}'),
      ($2,'car','รถยนต์ รายชั่วโมง','Car hourly',3000,'hour',$4,'{}'),
      ($3,'car','รถยนต์ รายชั่วโมง','Car hourly',2000,'hour',$4,'{"conditions_th":"ฟรี 2 ชม. แรกเมื่อซื้อสินค้า","conditions_en":"First 2 h free with purchase"}')`,
      [S.sites.A, S.sites.B, S.sites.C, from]);

    await q(`INSERT INTO integrations (id, org_id, name, kind, credential_ref, enabled) VALUES
      ($1,$3,'Synthetic feed (dev only)','third_party','env:JOD_DEV_CONNECT_SECRET',true),
      ($2,$3,'Operator manual report','manual','none',true)`, [S.integration, S.manualIntegration, S.operatorOrg]);
    const map = (stream: string, siteId: string, zoneId: string | null) =>
      q(`INSERT INTO source_mappings (integration_id, external_stream_id, site_id, zone_id, authoritative, freshness_seconds)
         VALUES ($1,$2,$3,$4,true,120) RETURNING id`, [S.integration, stream, siteId, zoneId]);
    const ids = {
      A2: (await map(S.streams.A2, S.sites.A, S.zones.A2)).rows[0].id,
      A3: (await map(S.streams.A3, S.sites.A, S.zones.A3)).rows[0].id,
      B: (await map(S.streams.B, S.sites.B, null)).rows[0].id,
      C: (await map(S.streams.C, S.sites.C, null)).rows[0].id,
    };

    if (opts.withReadings !== false) {
      const reading = async (mappingId: string, key: string, cap: number, avail: number) => {
        const ev = (await q(`INSERT INTO provider_events (integration_id, mapping_id, external_event_id, payload_hash, sequence, observed_at,
            capacity, occupied, available, event_state) VALUES ($1,$2,$3,'seed',1,$4,$5,$6,$7,'accepted') RETURNING id, received_at`,
          [S.integration, mappingId, `seed-${key}`, now, cap, cap - avail, avail])).rows[0];
        await q(`INSERT INTO availability_latest (mapping_id, event_id, sequence, observed_at, received_at, fresh_until, capacity, occupied, available)
          VALUES ($1,$2,1,$3,$4,$3::timestamptz + interval '120 seconds',$5,$6,$7)`, [mappingId, ev.id, now, ev.received_at, cap, cap - avail, avail]);
      };
      await reading(ids.A2, 'a2', 120, 12);
      await reading(ids.A3, 'a3', 200, 30);
      await reading(ids.B, 'b', 40, 3);
      await reading(ids.C, 'c', 80, 0);
    }
    await q('COMMIT');
    return ids;
  } catch (e) {
    await q('ROLLBACK');
    throw e;
  } finally {
    await c.end();
  }
}

if (require.main === module) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  seed(url).then(() => console.log('seeded synthetic data (readings fresh for 120 s; run scripts/simulate-feed.ts to keep them live)'),
    (e) => { console.error(e); process.exit(1); });
}
