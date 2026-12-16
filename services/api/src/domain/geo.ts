/** Viewport validation (docs/handoff/API.md): bbox = minLng,minLat,maxLng,maxLat; MVP is Thailand-only. */

export interface BBox {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

/** Generous envelope around Thailand. */
export const THAILAND: BBox = { minLng: 97.0, minLat: 5.4, maxLng: 106.0, maxLat: 20.7 };
/** Largest viewport side in degrees we will answer (~110 km per degree). */
export const MAX_BBOX_SPAN_DEG = 3;

export class BBoxError extends Error {
  constructor(
    public readonly code: 'BBOX_FORMAT' | 'BBOX_ORDER' | 'BBOX_TOO_LARGE' | 'OUT_OF_AREA',
    message: string,
  ) {
    super(message);
  }
}

export function parseBBox(raw: string | undefined): BBox {
  if (!raw) throw new BBoxError('BBOX_FORMAT', 'bbox is required');
  const parts = raw.split(',').map((s) => s.trim());
  if (parts.length !== 4 || parts.some((p) => p === '' || !Number.isFinite(Number(p)))) {
    throw new BBoxError('BBOX_FORMAT', 'bbox must be minLng,minLat,maxLng,maxLat');
  }
  const [minLng, minLat, maxLng, maxLat] = parts.map(Number) as [number, number, number, number];
  if (minLng < -180 || maxLng > 180 || minLat < -90 || maxLat > 90) {
    throw new BBoxError('BBOX_FORMAT', 'bbox coordinates out of range');
  }
  // minLng > maxLng would mean crossing the antimeridian; never valid for Thailand.
  if (minLng >= maxLng || minLat >= maxLat) throw new BBoxError('BBOX_ORDER', 'bbox min must be less than max');
  if (maxLng - minLng > MAX_BBOX_SPAN_DEG || maxLat - minLat > MAX_BBOX_SPAN_DEG) {
    throw new BBoxError('BBOX_TOO_LARGE', `bbox side must be at most ${MAX_BBOX_SPAN_DEG} degrees`);
  }
  const b = { minLng, minLat, maxLng, maxLat };
  if (!intersects(b, THAILAND)) throw new BBoxError('OUT_OF_AREA', 'JOD currently covers Thailand only');
  return b;
}

export function intersects(a: BBox, b: BBox): boolean {
  return a.minLng < b.maxLng && a.maxLng > b.minLng && a.minLat < b.maxLat && a.maxLat > b.minLat;
}

/** Clustering grid cell size (degrees) for a zoom level; null means return individual sites. */
export function clusterGridSize(zoom: number): number | null {
  if (zoom >= 14) return null;
  // ~64 px cells on a 256 px tile.
  return 360 / 2 ** zoom / 4;
}
