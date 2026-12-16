import { describe, expect, it } from 'vitest';
import { clusterGridSize, parseBBox } from '../../src/domain/geo';

describe('parseBBox', () => {
  it('parses minLng,minLat,maxLng,maxLat', () => {
    expect(parseBBox('100.45,13.65,100.6,13.8')).toEqual({ minLng: 100.45, minLat: 13.65, maxLng: 100.6, maxLat: 13.8 });
  });
  it.each([
    ['', 'BBOX_FORMAT'],
    ['1,2,3', 'BBOX_FORMAT'],
    ['a,b,c,d', 'BBOX_FORMAT'],
    ['100.6,13.65,100.45,13.8', 'BBOX_ORDER'],
    ['170,13,-170,14', 'BBOX_ORDER'],
    ['99,12,104,14', 'BBOX_TOO_LARGE'],
    ['2.3,48.8,2.4,48.9', 'OUT_OF_AREA'],
  ])('rejects %s', (raw, code) => {
    expect(() => parseBBox(raw)).toThrowError(expect.objectContaining({ code }));
  });
  it('clusters below zoom 14 only', () => {
    expect(clusterGridSize(14)).toBeNull();
    expect(clusterGridSize(10)).toBeGreaterThan(clusterGridSize(12)!);
  });
});
