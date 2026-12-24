import { describe, expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { BuildingBulk, bareGround } from './bare-ground.ts';
import { lowerTowns } from './elevation-map.ts';
import {
  type ElevationWindow,
  encodeLevel,
  FARTHEST_ZOOM,
  LEVEL_SIZE,
  levelWindow,
  NEAREST_ZOOM,
} from './ground-levels.ts';
import { metersPerPixel, toPixel } from './mercator.ts';
import { STANDING } from './skyline.ts';

const SPACING_M = 15;
const terrain = (size: number, elevationAt: (x: number, y: number) => number): ElevationWindow => ({
  zoom: 12,
  left: 0,
  top: 0,
  size,
  spacingM: SPACING_M,
  elevations: Float32Array.from({ length: size ** 2 }, (_, i) =>
    elevationAt(i % size, Math.floor(i / size)),
  ),
});
/** 边长 8 格的街区，中心在 (60, 60)，占地四成、楼高 heightM */
const block = (heightM: number) => {
  const bulk = new BuildingBulk({ size: 120, spacingM: SPACING_M });
  bulk.add(56, 63.9, 56, 63.9, (8 * SPACING_M) ** 2 * 0.4 * heightM);
  return bulk;
};
const inBlock = (x: number, y: number) => Math.max(Math.abs(x - 59.5), Math.abs(y - 59.5)) < 4;
const at = (elevations: Float32Array | null, x: number, y: number) =>
  elevations?.[y * 120 + x] ?? Number.NaN;

describe('去掉混在高程中的楼高', () => {
  it('街区降到四周街道的高度，别处不变', () => {
    const ground = bareGround(
      terrain(120, (x, y) => (inBlock(x, y) ? 24 : 4)),
      block(60),
    );
    expect(at(ground, 59, 59)).toBeCloseTo(4, 1);
    expect(at(ground, 20, 20)).toBeCloseTo(4, 5);
  });

  it('斜坡仍是斜坡', () => {
    const slope = (x: number) => 0.2 * SPACING_M * x;
    const ground = bareGround(
      terrain(120, (x, y) => slope(x) + (inBlock(x, y) ? 20 : 0)),
      block(60),
    );
    expect(at(ground, 59, 59)).toBeCloseTo(slope(59), 0);
    expect(at(ground, 30, 59)).toBeCloseTo(slope(30), 1);
  });

  it('山脊上只有矮房时，至多降低矮房所能解释的一点', () => {
    const ridge = (x: number) => 100 - 6 * Math.abs(x - 59);
    const ground = bareGround(terrain(120, ridge), block(6));
    expect(ridge(59) - at(ground, 59, 59)).toBeGreaterThan(1);
    expect(ridge(59) - at(ground, 59, 59)).toBeLessThan(2 * 0.4 * 6);
  });

  it('没有楼的地方不作改动', () => {
    const bulk = new BuildingBulk({ size: 120, spacingM: SPACING_M });
    expect(
      bareGround(
        terrain(120, (x) => (x % 40) * 5),
        bulk,
      ),
    ).toBeNull();
  });
});

// 平时约 3 秒，机器繁忙时可能超过默认的 5 秒
it('机位的海拔与天际线随地面一起修正，各级仍以同一只眼睛为准', { timeout: 20_000 }, () => {
  const site = { latitude: 31 * RAD, longitude: 121 * RAD };
  // 平地高 5 m，机位四周 200 m 见方内的高程多出 15 m
  const levels = Array.from({ length: NEAREST_ZOOM - FARTHEST_ZOOM + 1 }, (_, i) => {
    const zoom = NEAREST_ZOOM - i;
    const window = levelWindow(site.latitude, site.longitude, zoom);
    const elevations = new Float32Array(LEVEL_SIZE ** 2).fill(5);
    const spacingM = metersPerPixel(site.latitude, zoom);
    const [x, y] = toPixel(site.latitude, site.longitude, zoom);
    const [column, row] = [Math.floor(x) - window.left, Math.floor(y) - window.top];
    if (i === 0)
      for (let dy = -6; dy <= 6; dy++)
        for (let dx = -6; dx <= 6; dx++) elevations[(row + dy) * LEVEL_SIZE + column + dx] = 20;
    return encodeLevel({ ...window, spacingM, elevations }, 20);
  });
  const middle = LEVEL_SIZE / 2;
  const bulk = new BuildingBulk(levels[0]);
  bulk.add(middle - 8, middle + 8, middle - 8, middle + 8, 260 ** 2 * 20);
  const lowered = lowerTowns(levels, bulk, site, STANDING);
  expect(lowered?.elevationM).toBeCloseTo(5, 1);
  expect(lowered?.levels.map(({ groundElevationM }) => Math.round(groundElevationM))).toEqual(
    levels.map(() => 5),
  );
  // 平地的地平线略低于水平方向
  expect(lowered?.skyline.top[0]).toBeCloseTo(-Math.sqrt((2 * 2) / 6.371e6), 3);
  // 只有最近的一级重新计算了法线
  expect(lowered?.levels.map(({ normals }) => normals !== undefined).indexOf(false)).toBe(1);
});
