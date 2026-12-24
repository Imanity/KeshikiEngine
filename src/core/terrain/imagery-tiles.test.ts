import { describe, expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import {
  ancestorOf,
  COARSEST_ZOOM,
  FINEST_ZOOM,
  imageryTiles,
  imageryZoomAt,
  MAX_IMAGERY_TILES,
  tileKey,
  withAncestors,
} from './imagery-tiles.ts';
import { toMercator } from './mercator.ts';
import { computeSkyline } from './skyline.ts';

const HOME = { latitude: 31 * RAD, longitude: 103 * RAD };
const lookFrom = (eyeHeightM: number) => {
  const viewpoint = { ...HOME, elevationM: 0, eyeHeightM, refraction: true };
  const level = { fromM: 100, toM: 400_000, spacingM: 500, sample: () => 0 };
  return imageryTiles(computeSkyline(viewpoint, [level], 720), HOME);
};

describe('机位所需的影像', () => {
  const { angle, tiles } = lookFrom(200);

  const keys = new Set(tiles.map(tileKey));

  it('含脚下最细一级的一块，不重复，也不超过上限', () => {
    const [x, y] = toMercator(HOME.latitude, HOME.longitude).map((p) =>
      Math.floor(p * 2 ** FINEST_ZOOM),
    );
    expect(keys).toContain(tileKey({ zoom: FINEST_ZOOM, x, y }));
    expect(keys.size).toBe(tiles.length);
    expect(tiles.length).toBeLessThanOrEqual(MAX_IMAGERY_TILES);
  });

  it('先载入的几块已铺满画面，其后由细到粗', () => {
    const start = tiles.findIndex(({ zoom }) => zoom === FINEST_ZOOM);
    const overview = new Set(tiles.slice(0, start).map(tileKey));
    const zooms = tiles.slice(start).map(({ zoom }) => zoom);
    expect(start).toBeLessThan(tiles.length / 4);
    expect(zooms).toEqual([...zooms].sort((a, b) => b - a));
    for (const tile of tiles.slice(start)) {
      const covered = [1, 2, 3].map((up) => ancestorOf(tile, up)).filter((t) => t !== null);
      expect(covered.some((t) => overview.has(tileKey(t)))).toBe(true);
    }
  });

  it('距离每远一倍粗一级，不超出范围', () => {
    const at = (distanceM: number) => imageryZoomAt(distanceM, HOME.latitude, angle);
    expect(at(40_000) - at(80_000)).toBe(1);
    expect(at(1)).toBe(FINEST_ZOOM);
    expect(at(1e9)).toBe(COARSEST_ZOOM);
  });

  it('看得见的地面太多时，整体降低分辨率', () => {
    const high = lookFrom(8_000);
    expect(high.tiles.length).toBeLessThanOrEqual(MAX_IMAGERY_TILES);
    expect(high.angle).toBeGreaterThan(angle);
  });

  it('连同更粗的瓦片，直到最粗一级', () => {
    const all = withAncestors([
      { zoom: 10, x: 805, y: 419 },
      { zoom: 10, x: 804, y: 419 },
    ]);
    expect(all).toHaveLength(4);
    expect(all).toContainEqual({ zoom: 9, x: 402, y: 209 });
    expect(all).toContainEqual({ zoom: 8, x: 201, y: 104 });
  });
});
