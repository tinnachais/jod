import { Controller, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiError } from '../common/api-error';
import { Clock } from '../common/clock';
import { Db } from '../db/db.service';
import { validateEvent } from './event';
import { NonceCache, sha256Hex, sign, signatureMatches, timestampAcceptable } from './hmac';
import { IngestService } from './ingest.service';
import { SecretResolver } from './secrets';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NONCE_RE = /^[A-Za-z0-9_-]{16,128}$/;

/** JOD Connect signed ingest. Auth failures are deliberately indistinguishable (401 UNAUTHORIZED). */
@Controller('connect')
export class ConnectController {
  private readonly nonces = new NonceCache();

  constructor(
    private readonly db: Db,
    private readonly secrets: SecretResolver,
    private readonly ingest: IngestService,
    private readonly clock: Clock,
  ) {}

  @Post('events/availability')
  @HttpCode(200)
  async availability(@Req() req: Request & { rawBody?: Buffer }) {
    const keyId = req.header('x-jod-key-id') ?? '';
    const ts = req.header('x-jod-timestamp') ?? '';
    const nonce = req.header('x-jod-nonce') ?? '';
    const sig = req.header('x-jod-signature') ?? '';
    const raw = req.rawBody ?? Buffer.alloc(0);
    const now = this.clock.now();

    if (!UUID_RE.test(keyId) || !NONCE_RE.test(nonce) || !timestampAcceptable(ts, now)) throw ApiError.unauthorized();
    const integ = (
      await this.db.query<{ id: string; credential_ref: string }>(
        `SELECT i.id, i.credential_ref FROM integrations i JOIN organizations o ON o.id = i.org_id
         WHERE i.id = $1 AND i.enabled AND o.status = 'verified'`,
        [keyId],
      )
    )[0];
    const secret = integ ? this.secrets.resolve(integ.credential_ref) : null;
    const path = req.originalUrl.split('?')[0] ?? '';
    // Compute even when the integration is unknown so timing does not reveal which key ids exist.
    const expected = sign(secret ?? 'unknown-integration-placeholder', 'POST', path, ts, nonce, raw);
    if (!integ || !secret || !signatureMatches(expected, sig)) throw ApiError.unauthorized();
    if (!this.nonces.claim(integ.id, nonce, now.getTime())) throw ApiError.unauthorized('REPLAYED', 'Nonce already used');

    let body: unknown;
    try {
      body = JSON.parse(raw.toString('utf8'));
    } catch {
      throw ApiError.unprocessable('INVALID_JSON', 'Body is not valid JSON');
    }
    const v = validateEvent(body, now);
    if (!v.ok) throw ApiError.unprocessable(v.code, v.message);
    return this.ingest.ingest(integ.id, v.event, sha256Hex(raw));
  }
}
