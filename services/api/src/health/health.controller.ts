import { Controller, Get } from '@nestjs/common';
import { Clock } from '../common/clock';
import { Db } from '../db/db.service';

@Controller('health')
export class HealthController {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
  ) {}

  @Get()
  async health() {
    let status: 'ok' | 'degraded' = 'ok';
    try {
      await this.db.query('SELECT 1');
    } catch {
      status = 'degraded';
    }
    return { status, checkedAt: this.clock.now().toISOString() };
  }
}
