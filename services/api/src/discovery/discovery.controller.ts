import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiError } from '../common/api-error';
import { DiscoveryService, Filters } from './discovery.service';
import { Locale } from './rates';

type Q = Record<string, string | string[] | undefined>;

function one(q: Q, k: string): string | undefined {
  const v = q[k];
  if (Array.isArray(v)) throw ApiError.badRequest('INVALID_PARAM', `${k} given more than once`);
  return v === '' ? undefined : v;
}

function num(q: Q, k: string, min: number, max: number, integer = false): number | undefined {
  const v = one(q, k);
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
    throw ApiError.badRequest('INVALID_PARAM', `${k} must be ${integer ? 'an integer' : 'a number'} in [${min}, ${max}]`);
  }
  return n;
}

function bool(q: Q, k: string): boolean | undefined {
  const v = one(q, k);
  if (v === undefined) return undefined;
  if (v === 'true') return true;
  if (v === 'false') return false;
  throw ApiError.badRequest('INVALID_PARAM', `${k} must be true or false`);
}

function locale(q: Q): Locale {
  const v = one(q, 'locale');
  if (v === undefined || v === 'th') return 'th';
  if (v === 'en') return 'en';
  throw ApiError.badRequest('INVALID_PARAM', 'locale must be th or en');
}

const VEHICLES = new Set(['car', 'motorcycle', 'ev', 'accessible', 'van']);

function filters(q: Q): Filters {
  const vehicleType = one(q, 'vehicleType');
  if (vehicleType !== undefined && !VEHICLES.has(vehicleType)) throw ApiError.badRequest('INVALID_PARAM', 'unknown vehicleType');
  const text = one(q, 'q');
  if (text !== undefined && text.length > 100) throw ApiError.badRequest('INVALID_PARAM', 'q is too long');
  return {
    q: text,
    vehicleType,
    availableOnly: bool(q, 'availableOnly'),
    openOnly: bool(q, 'openOnly'),
    evOnly: bool(q, 'evOnly'),
    accessibleOnly: bool(q, 'accessibleOnly'),
    maxHourlySatang: num(q, 'maxHourlySatang', 0, 10_000_000, true),
    locale: locale(q),
  };
}

const SORTS = new Set(['distance', 'price', 'availability', 'relevance']);

/** Public discovery (x-access: public). Never returns unpublished sites. */
@Controller()
export class DiscoveryController {
  constructor(private readonly svc: DiscoveryService) {}

  @Get('sites')
  @Header('Cache-Control', 'public, max-age=15')
  search(@Query() q: Q) {
    const sort = one(q, 'sort');
    if (sort !== undefined && !SORTS.has(sort)) throw ApiError.badRequest('INVALID_PARAM', 'invalid sort');
    return this.svc.search({
      ...filters(q),
      lat: num(q, 'lat', -90, 90),
      lng: num(q, 'lng', -180, 180),
      radiusMeters: num(q, 'radiusMeters', 100, 50_000, true),
      sort: sort as 'distance' | 'price' | 'availability' | 'relevance' | undefined,
      cursor: one(q, 'cursor'),
      limit: num(q, 'limit', 1, 100, true) ?? 20,
    });
  }

  @Get('map')
  @Header('Cache-Control', 'public, max-age=15')
  map(@Query() q: Q) {
    const zoom = num(q, 'zoom', 0, 22, true);
    if (zoom === undefined) throw ApiError.badRequest('INVALID_PARAM', 'zoom is required');
    return this.svc.map(one(q, 'bbox'), zoom, filters(q));
  }

  @Get('sites/:siteId')
  @Header('Cache-Control', 'public, max-age=15')
  detail(@Param('siteId') id: string, @Query() q: Q) {
    const vehicleType = one(q, 'vehicleType');
    if (vehicleType !== undefined && !VEHICLES.has(vehicleType)) throw ApiError.badRequest('INVALID_PARAM', 'unknown vehicleType');
    return this.svc.detail(id, locale(q), vehicleType);
  }

  @Get('sites/:siteId/availability')
  @Header('Cache-Control', 'no-store')
  availability(@Param('siteId') id: string) {
    return this.svc.availability(id);
  }
}
