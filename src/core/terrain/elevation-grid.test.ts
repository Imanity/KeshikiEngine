import { describe, expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { ElevationGrid } from './elevation-grid.ts';
import { metersPerPixel, TERRAIN_TILE_SIZE, toPixel } from './mercator.ts';

const ZOOM = 12;
const summit = { latitude: 31.1063572 * RAD, longitude: 102.9019889 * RAD };
const [px, py] = toPixel(summit.latitude, summit.longitude, ZOOM);
const scale = metersPerPixel(summit.latitude, ZOOM);
/** 向北偏移若干米处的纬度 */
const north = (meters: number) => summit.latitude + meters / 6_371_000;

/** 山坡每米下降的高度，约 56° */
const SLOPE = 1.5;

/** 一座圆锥山，峰顶在给定半径内被削平为 6000 m */
async function conicalPeak(flatRadiusM: number) {
  const grid = new ElevationGrid(ZOOM);
  const [tx, ty] = [px, py].map((p) => Math.floor(p / TERRAIN_TILE_SIZE));
  await grid.load(tx, ty, async () =>
    Float32Array.from({ length: TERRAIN_TILE_SIZE ** 2 }, (_, i) => {
      const x = tx * TERRAIN_TILE_SIZE + (i % TERRAIN_TILE_SIZE) + 0.5;
      const y = ty * TERRAIN_TILE_SIZE + Math.floor(i / TERRAIN_TILE_SIZE) + 0.5;
      return 6000 - SLOPE * Math.max(0, Math.hypot(x - px, y - py) * scale - flatRadiusM);
    }),
  );
  return grid;
}

describe('峰顶修正', () => {
  it('峰顶达到实测海拔，山腰保持不变', async () => {
    const grid = await conicalPeak(200);
    const before = grid.sample(north(800), summit.longitude);
    expect(grid.raise({ ...summit, elevationM: 6200 })).toBe(true);
    expect(grid.sample(summit.latitude, summit.longitude)).toBeCloseTo(6200, 0);
    expect(grid.sample(north(800), summit.longitude)).toBe(before);
  });

  it('自峰顶向外单调下降，坡度只比原来略陡', async () => {
    const grid = await conicalPeak(200);
    grid.raise({ ...summit, elevationM: 6200 });
    const profile = Array.from({ length: 60 }, (_, i) =>
      grid.sample(north(i * 10), summit.longitude),
    );
    for (let i = 1; i < profile.length; i++) {
      expect(profile[i]).toBeLessThanOrEqual(profile[i - 1] + 1e-3);
      expect(profile[i - 1] - profile[i]).toBeLessThan(10 * (SLOPE + 0.5) + 1);
    }
  });

  it('点位偏离峰顶时，以高程数据中的峰顶为准', async () => {
    const [grid, exact] = [await conicalPeak(0), await conicalPeak(0)];
    grid.raise({ ...summit, latitude: north(120), elevationM: 6100 });
    exact.raise({ ...summit, elevationM: 6100 });
    for (const offset of [-150, 0, 120, 250])
      expect(grid.sample(north(offset), summit.longitude)).toBeCloseTo(
        exact.sample(north(offset), summit.longitude),
        1,
      );
  });

  it('不压低旁边更高的地形', async () => {
    const grid = await conicalPeak(0);
    const before = grid.sample(summit.latitude, summit.longitude);
    // 主峰以北 400 m 的卫峰，抬升范围覆盖主峰
    expect(grid.raise({ ...summit, latitude: north(400), elevationM: 5800 })).toBe(true);
    expect(grid.sample(summit.latitude, summit.longitude)).toBeGreaterThanOrEqual(before);
  });

  it.each([
    ['实测低于数据时不降低', 5900],
    ['相差过大时视为数据有误', 6500],
  ])('%s', async (_, elevationM) => {
    const grid = await conicalPeak(200);
    expect(grid.raise({ ...summit, elevationM })).toBe(false);
    expect(grid.sample(summit.latitude, summit.longitude)).toBeCloseTo(6000, 1);
  });

  it('没有载入高程的地方不处理', () => {
    expect(new ElevationGrid(ZOOM).raise({ ...summit, elevationM: 6200 })).toBe(false);
  });
});
