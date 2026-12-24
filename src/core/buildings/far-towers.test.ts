import { expect, it } from 'vitest';
import { toHalf } from '../math/half-float.ts';
import { RAD } from '../math/vec3.ts';
import type { LevelHeights } from '../terrain/ground-levels.ts';
import { metersPerPixel, toMercator, worldSize } from '../terrain/mercator.ts';
import { apparentAltitude } from '../terrain/skyline.ts';
import { addFarTowers } from './far-towers.ts';
import { type HighRise, packOutline } from './high-rises.ts';
import { MassBuilder } from './massing.ts';
import { silhouetteOf } from './silhouette.ts';

const SHINJUKU = { latitude: 35.69 * RAD, longitude: 139.7 * RAD, refraction: true };
const [GROUND_M, EYE_HEIGHT_M] = [38, 2];

/** 机位在 38 m 高处，四周海拔处处为 0 */
function flatGround(): LevelHeights[] {
  const [zoom, size] = [6, 64];
  const [x, y] = toMercator(SHINJUKU.latitude, SHINJUKU.longitude).map((v) => v * worldSize(zoom));
  return [
    {
      zoom,
      size,
      left: Math.floor(x) - size / 2,
      top: Math.floor(y) - size / 2,
      spacingM: metersPerPixel(SHINJUKU.latitude, zoom),
      groundElevationM: GROUND_M,
      highestM: 0,
      heights: new Uint16Array(size * size).fill(toHalf(-GROUND_M)),
    } as LevelHeights,
  ];
}

/** 中心在 (latitude, longitude)（度）、约 50 m 见方的楼 */
function tower(name: string, latitude: number, longitude: number, heightM: number): HighRise {
  const [dx, dy] = [0.00028, 0.00023];
  const outline = [
    [-dx, -dy],
    [dx, -dy],
    [dx, dy],
    [-dx, dy],
  ].map(([x, y]): [number, number] => [longitude + x, latitude + y]);
  return [name, 0, [0, heightM, 0, ...packOutline(outline)]];
}

// 晴空塔在新宿以东约 10 km
const SKYTREE = tower('晴空塔', 35.7101, 139.8107, 634);

function addAll(rows: HighRise[], isDrawn = () => false, refraction = true) {
  const builder = new MassBuilder();
  const site = { ...SHINJUKU, refraction };
  const towers = addFarTowers(builder, rows, site, flatGround(), isDrawn, 7);
  return { towers, silhouette: silhouetteOf(EYE_HEIGHT_M, builder.finish()) };
}

it('立在应有的方位与高度，计入地球曲率与大气折射', () => {
  const { towers, silhouette } = addAll([SKYTREE]);
  expect(towers).toEqual([{ name: '晴空塔', heightM: 634, guessed: false }]);
  const column = silhouette.tops.indexOf(Math.max(...silhouette.tops));
  const azimuth = ((column + 0.5) / silhouette.tops.length) * 360;
  expect(azimuth).toBeGreaterThan(77);
  expect(azimuth).toBeLessThan(78.5);
  const distanceM = silhouette.distances[column];
  expect(distanceM).toBeGreaterThan(10_100);
  expect(distanceM).toBeLessThan(10_400);
  const expected = apparentAltitude(GROUND_M + EYE_HEIGHT_M, 634, distanceM);
  expect(silhouette.tops[column] / RAD).toBeCloseTo(expected / RAD, 1);
  // 10 km 处折射抬高 0.13 × 10.2² km² / 2R ≈ 1.07 m，合 0.006°
  const straight = addAll([SKYTREE], undefined, false).silhouette.tops[column];
  expect((silhouette.tops[column] - straight) * distanceM).toBeCloseTo(1.07, 1);
  expect(silhouette.owners[column]).toBe(7);
});

it('太远、看上去太矮，或已经画出的不加入', () => {
  expect(addAll([tower('远', 36.3, 139.7, 600)]).towers).toEqual([]);
  // 40 km 外的 100 m 只有 0.14°
  expect(addAll([tower('矮', 36.05, 139.7, 100)]).towers).toEqual([]);
  expect(addAll([SKYTREE], () => true).towers).toEqual([]);
});
