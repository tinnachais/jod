import { Injectable } from '@nestjs/common';
import { ApiError } from '../common/api-error';
import { Db } from '../db/db.service';
import { AvailabilityEvent } from './event';

export interface IngestResult {
  eventId: string;
  status: 'accepted' | 'duplicate' | 'older';
  receivedAt: string;
}

/**
 * Architecture.md "Data path" step 3: one transaction inserts the deduplicated event, advances
 * availability_latest only for newer source ordering, and writes an outbox row. Duplicates do not
 * touch latest or outbox; same eventId with a different body is a 409.
 */
@Injectable()
export class IngestService {
  constructor(private readonly db: Db) {}

  async ingest(integrationId: string, ev: AvailabilityEvent, payloadHash: string): Promise<IngestResult> {
    return this.db.tx(async (c) => {
      const mapping = (
        await c.query<{ id: string; site_id: string; zone_id: string | null; freshness_seconds: number }>(
          `SELECT id, site_id, zone_id, freshness_seconds FROM source_mappings
           WHERE integration_id = $1 AND external_stream_id = $2 AND enabled FOR UPDATE`,
          [integrationId, ev.externalStreamId],
        )
      ).rows[0];
      if (!mapping) throw ApiError.unprocessable('UNKNOWN_STREAM', 'externalStreamId is not mapped for this integration');

      const dup = await this.existing(c, integrationId, ev, payloadHash);
      if (dup) return dup;

      const latest = (
        await c.query<{ sequence: string; observed_at: Date }>(
          `SELECT sequence, observed_at FROM availability_latest WHERE mapping_id = $1 FOR UPDATE`,
          [mapping.id],
        )
      ).rows[0];
      const older =
        latest !== undefined && (ev.sequence <= Number(latest.sequence) || ev.observedAt.getTime() < latest.observed_at.getTime());

      const inserted = (
        await c.query<{ id: string; received_at: Date }>(
          `INSERT INTO provider_events (integration_id, mapping_id, external_event_id, payload_hash, sequence, observed_at,
             capacity, occupied, available, event_state)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           ON CONFLICT (integration_id, external_event_id) DO NOTHING
           RETURNING id, received_at`,
          [integrationId, mapping.id, ev.eventId, payloadHash, ev.sequence, ev.observedAt, ev.capacity, ev.occupied, ev.available,
            older ? 'older' : 'accepted'],
        )
      ).rows[0];
      if (!inserted) {
        // Lost a race with the same eventId on another mapping/connection.
        const again = await this.existing(c, integrationId, ev, payloadHash);
        if (again) return again;
        throw ApiError.conflict('EVENT_CONFLICT', 'eventId already used');
      }
      if (older) return { eventId: ev.eventId, status: 'older', receivedAt: inserted.received_at.toISOString() };

      await c.query(
        `INSERT INTO availability_latest (mapping_id, event_id, sequence, observed_at, received_at, fresh_until, capacity, occupied, available)
         VALUES ($1,$2,$3,$4,$5,$4::timestamptz + make_interval(secs => $6),$7,$8,$9)
         ON CONFLICT (mapping_id) DO UPDATE SET event_id = EXCLUDED.event_id, sequence = EXCLUDED.sequence,
           observed_at = EXCLUDED.observed_at, received_at = EXCLUDED.received_at, fresh_until = EXCLUDED.fresh_until,
           capacity = EXCLUDED.capacity, occupied = EXCLUDED.occupied, available = EXCLUDED.available`,
        [mapping.id, inserted.id, ev.sequence, ev.observedAt, inserted.received_at, mapping.freshness_seconds, ev.capacity, ev.occupied,
          ev.available],
      );
      await c.query(`INSERT INTO outbox (topic, aggregate_id, payload) VALUES ('availability.updated', $1, $2)`, [
        mapping.site_id,
        { siteId: mapping.site_id, zoneId: mapping.zone_id, mappingId: mapping.id, eventId: inserted.id },
      ]);
      return { eventId: ev.eventId, status: 'accepted', receivedAt: inserted.received_at.toISOString() };
    });
  }

  private async existing(
    c: { query: Db['pool']['query'] },
    integrationId: string,
    ev: AvailabilityEvent,
    payloadHash: string,
  ): Promise<IngestResult | null> {
    const row = (
      await c.query<{ payload_hash: string; received_at: Date }>(
        `SELECT payload_hash, received_at FROM provider_events WHERE integration_id = $1 AND external_event_id = $2`,
        [integrationId, ev.eventId],
      )
    ).rows[0];
    if (!row) return null;
    if (row.payload_hash !== payloadHash) throw ApiError.conflict('EVENT_CONFLICT', 'eventId reused with a different body');
    return { eventId: ev.eventId, status: 'duplicate', receivedAt: row.received_at.toISOString() };
  }
}
