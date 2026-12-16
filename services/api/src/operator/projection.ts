import type { PoolClient } from 'pg';
import { SiteDraft } from './site-draft';

type Q = Pick<PoolClient, 'query'>;

/** Reads the current public projection of a site back into draft form (for editing and review diffs). */
export async function projectionToDraft(c: Q, siteId: string, now: Date): Promise<SiteDraft | null> {
  const s = (
    await c.query(
      `SELECT name_th, name_en, address_th, address_en, province, district, ST_Y(point::geometry) AS lat, ST_X(point::geometry) AS lng,
              site_type, timezone, aggregate_mode, aliases, amenities, vehicle_rules, contacts
       FROM sites WHERE id = $1`,
      [siteId],
    )
  ).rows[0];
  if (!s) return null;
  const [entrances, zones, rates, hours] = await Promise.all([
    c.query(
      `SELECT id, name_th, name_en, ST_Y(point::geometry) AS lat, ST_X(point::geometry) AS lng, direction, clearance_cm, notes
       FROM entrances WHERE site_id = $1 AND active ORDER BY name_th`,
      [siteId],
    ),
    c.query(`SELECT id, name_th, name_en, kind, countable, nominal_capacity, parent_id FROM zones WHERE site_id = $1 AND active ORDER BY name_th`, [
      siteId,
    ]),
    c.query(
      `SELECT vehicle_type, label_th, label_en, base_amount_satang, rate_unit, rules FROM rate_plans
       WHERE site_id = $1 AND effective_from <= $2 AND (effective_to IS NULL OR effective_to > $2) ORDER BY vehicle_type, label_th`,
      [siteId, now],
    ),
    c.query(`SELECT weekday, opens_at::text, closes_at::text, overnight, is_24h FROM operation_hours WHERE site_id = $1 ORDER BY weekday, opens_at`, [
      siteId,
    ]),
  ]);
  return {
    nameTh: s.name_th,
    nameEn: s.name_en,
    addressTh: s.address_th,
    addressEn: s.address_en,
    province: s.province,
    district: s.district,
    point: { lat: Number(s.lat), lng: Number(s.lng) },
    siteType: s.site_type,
    timezone: s.timezone,
    aggregateMode: s.aggregate_mode,
    aliases: s.aliases ?? [],
    amenities: s.amenities ?? {},
    vehicleRules: s.vehicle_rules ?? {},
    contact: s.contacts ?? {},
    entrances: entrances.rows.map((e) => ({
      id: e.id,
      nameTh: e.name_th,
      nameEn: e.name_en,
      point: { lat: Number(e.lat), lng: Number(e.lng) },
      direction: e.direction ?? 'both',
      clearanceCm: e.clearance_cm,
      notes: e.notes,
    })),
    zones: zones.rows.map((z) => ({
      id: z.id,
      nameTh: z.name_th,
      nameEn: z.name_en,
      kind: z.kind,
      countable: z.countable,
      nominalCapacity: z.nominal_capacity,
      parentId: z.parent_id,
    })),
    rates: rates.rows.map((r) => ({
      vehicleType: r.vehicle_type,
      labelTh: r.label_th,
      labelEn: r.label_en,
      baseAmountSatang: r.base_amount_satang == null ? null : Number(r.base_amount_satang),
      unit: r.rate_unit ?? 'other',
      conditionsTh: r.rules?.conditions_th ?? null,
      conditionsEn: r.rules?.conditions_en ?? null,
    })),
    hours: hours.rows.map((h) => ({
      weekday: h.weekday,
      opens: String(h.opens_at).slice(0, 5),
      closes: String(h.closes_at).slice(0, 5),
      overnight: h.overnight,
      is24h: h.is_24h,
    })),
  };
}

/**
 * Applies an approved draft to the public projection, in the caller's transaction.
 * Zones and entrances are upserted by their stable ids and deactivated (never deleted) when removed,
 * so source mappings and history keep their references.
 */
export async function applyProjection(c: Q, siteId: string, d: SiteDraft, version: number, now: Date) {
  await c.query(
    `UPDATE sites SET name_th=$2, name_en=$3, address_th=$4, address_en=$5, province=$6, district=$7,
       point=ST_SetSRID(ST_MakePoint($8,$9),4326)::geography, site_type=$10, timezone=$11, aggregate_mode=$12, aliases=$13,
       amenities=$14, vehicle_rules=$15, contacts=$16, public_version=$17, updated_at=$18,
       lifecycle = CASE WHEN lifecycle = 'draft' THEN 'published' ELSE lifecycle END
     WHERE id=$1`,
    [siteId, d.nameTh, d.nameEn, d.addressTh, d.addressEn, d.province, d.district, d.point.lng, d.point.lat, d.siteType, d.timezone,
      d.aggregateMode, d.aliases, d.amenities, d.vehicleRules, d.contact, version, now],
  );

  // Zones: insert/update without parents first, then set parents (self-referencing FK).
  const zoneIds = d.zones.map((z) => z.id);
  for (const z of d.zones) {
    const clash = (await c.query(`SELECT site_id FROM zones WHERE id = $1`, [z.id])).rows[0];
    if (clash && clash.site_id !== siteId) throw new Error('zone id belongs to another site');
    await c.query(
      `INSERT INTO zones (id, site_id, name_th, name_en, kind, countable, nominal_capacity, active, parent_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,true,NULL)
       ON CONFLICT (id) DO UPDATE SET name_th=EXCLUDED.name_th, name_en=EXCLUDED.name_en, kind=EXCLUDED.kind,
         countable=EXCLUDED.countable, nominal_capacity=EXCLUDED.nominal_capacity, active=true, parent_id=NULL`,
      [z.id, siteId, z.nameTh, z.nameEn, z.kind, z.countable, z.nominalCapacity],
    );
  }
  for (const z of d.zones.filter((x) => x.parentId)) {
    await c.query(`UPDATE zones SET parent_id = $2 WHERE id = $1`, [z.id, z.parentId]);
  }
  await c.query(`UPDATE zones SET active = false, countable = false WHERE site_id = $1 AND NOT (id = ANY($2::uuid[]))`, [siteId, zoneIds]);

  const entranceIds = d.entrances.map((e) => e.id);
  for (const e of d.entrances) {
    const clash = (await c.query(`SELECT site_id FROM entrances WHERE id = $1`, [e.id])).rows[0];
    if (clash && clash.site_id !== siteId) throw new Error('entrance id belongs to another site');
    await c.query(
      `INSERT INTO entrances (id, site_id, name_th, name_en, point, direction, clearance_cm, notes, active)
       VALUES ($1,$2,$3,$4,ST_SetSRID(ST_MakePoint($5,$6),4326)::geography,$7,$8,$9,true)
       ON CONFLICT (id) DO UPDATE SET name_th=EXCLUDED.name_th, name_en=EXCLUDED.name_en, point=EXCLUDED.point,
         direction=EXCLUDED.direction, clearance_cm=EXCLUDED.clearance_cm, notes=EXCLUDED.notes, active=true`,
      [e.id, siteId, e.nameTh, e.nameEn, e.point.lng, e.point.lat, e.direction, e.clearanceCm, e.notes],
    );
  }
  await c.query(`UPDATE entrances SET active = false WHERE site_id = $1 AND NOT (id = ANY($2::uuid[]))`, [siteId, entranceIds]);

  await c.query(`DELETE FROM operation_hours WHERE site_id = $1`, [siteId]);
  for (const h of d.hours) {
    await c.query(`INSERT INTO operation_hours (site_id, weekday, opens_at, closes_at, overnight, is_24h) VALUES ($1,$2,$3,$4,$5,$6)`, [
      siteId, h.weekday, h.opens, h.closes, h.overnight, h.is24h,
    ]);
  }

  // Rates: close current plans and start the approved set now (history kept).
  await c.query(`DELETE FROM rate_plans WHERE site_id = $1 AND effective_from >= $2`, [siteId, now]);
  await c.query(`UPDATE rate_plans SET effective_to = $2 WHERE site_id = $1 AND (effective_to IS NULL OR effective_to > $2)`, [siteId, now]);
  for (const r of d.rates) {
    await c.query(
      `INSERT INTO rate_plans (site_id, vehicle_type, label_th, label_en, base_amount_satang, rate_unit, rules, effective_from)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [siteId, r.vehicleType, r.labelTh, r.labelEn, r.baseAmountSatang, r.unit,
        { ...(r.conditionsTh ? { conditions_th: r.conditionsTh } : {}), ...(r.conditionsEn ? { conditions_en: r.conditionsEn } : {}) }, now],
    );
  }
}
