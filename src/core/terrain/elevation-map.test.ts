import { expect, it } from 'vitest';
import { boxes } from '../buildings/box.fixture.ts';
import { outcropOf } from '../buildings/outcrops.ts';
import { RAD } from '../math/vec3.ts';
import type { TileLoader } from './elevation-grid.ts';
import { lookoutOver, surveyTerrain, terrainTiles } from './elevation-map.ts';
import { distanceBetween, groundTrack } from './geodesy.ts';
import { tileKey } from './imagery-tiles.ts';
import { TERRAIN_TILE_SIZE } from './mercator.ts';
import { STANDING } from './skyline.ts';

const MARGIN_M = 10_000;

it.each([
  ['中纬度', { latitude: 31 * RAD, longitude: 103 * RAD }],
  ['高纬度', { latitude: 69 * RAD, longitude: 19 * RAD }],
  ['跨越 180° 经线', { latitude: -17 * RAD, longitude: 179.98 * RAD }],
])('预载后向任何方向移动都不缺瓦片：%s', (_, place) => {
  const around = new Set(terrainTiles(place.latitude, place.longitude, MARGIN_M).map(tileKey));
  for (let azimuth = 0; azimuth < 2 * Math.PI; azimuth += Math.PI / 6)
    for (const distanceM of [3_000, 0.99 * MARGIN_M]) {
      const [latitude, longitude] = groundTrack(place, azimuth)(distanceM);
      expect(distanceBetween(place, { latitude, longitude })).toBeCloseTo(distanceM, -1);
      const missing = terrainTiles(latitude, longitude, 0).map(tileKey);
      expect(missing.filter((key) => !around.has(key))).toEqual([]);
    }
});

it('换个高度与光路再看，与重新载入的结果相同，地形不变', { timeout: 20_000 }, async () => {
  const site = { latitude: 31 * RAD, longitude: 103 * RAD };
  // 东西走向的山脊与山谷，海拔 1000–3000 m
  const load: TileLoader = async (zoom, _, y) => {
    const size = TERRAIN_TILE_SIZE;
    const tile = new Float32Array(size ** 2);
    for (let row = 0; row < size; row++) {
      const elevationM = 2_000 + 1_000 * Math.sin(((y + row / size) / 2 ** zoom) * 20_000);
      tile.fill(elevationM, row * size, (row + 1) * size);
    }
    return tile;
  };
  const surveyAt = (outlook: typeof STANDING) =>
    surveyTerrain(
      site.latitude,
      site.longitude,
      outlook,
      load,
      Promise.resolve(null),
      Promise.resolve([]),
    );
  const high = { eyeHeightM: 200, refraction: false };
  const [low, expected] = [await surveyAt(STANDING), await surveyAt(high)];
  const look = lookoutOver(low.levels, null);
  const again = look(site, high, { withImagery: false });
  expect(expected.elevationM).toBe(low.elevationM);
  // toEqual 逐个比较几百万个数太慢
  low.levels.forEach(({ heights }, i) => {
    expect(heights.every((height, at) => height === expected.levels[i].heights[at])).toBe(true);
  });
  expect(again.elevationM).toBeCloseTo(low.elevationM, 0);
  expect(again.imagery).toBeNull();
  expect(look(site, STANDING, { withImagery: true }).imagery?.angle).toBe(low.imagery.angle);
  // 编码的相对误差为 1/4096，坡度不到 1
  const apart = (a: Float32Array, b: Float32Array) =>
    a.reduce((most, value, i) => Math.max(most, Math.abs(value - b[i])), 0);
  expect(apart(again.skyline.foot, expected.skyline.foot)).toBeLessThan(3e-4);
  expect(apart(again.skyline.top, expected.skyline.top)).toBeLessThan(3e-4);
  // 高处俯角更大：100 m 外的地面低了 198 m
  const lift = low.skyline.foot[900] - again.skyline.foot[900];
  expect(lift).toBeGreaterThan(1);
});

it('站在海中的礁石上时，眼睛在礁石以上，走下来便回到海面', { timeout: 20_000 }, async () => {
  const site = { latitude: 20 * RAD, longitude: 150 * RAD };
  const sea: TileLoader = async () => new Float32Array(TERRAIN_TILE_SIZE ** 2);
  const block = { west: -10, width: 20, south: -10, depth: 20, bottom: -3, top: 4 };
  const { positions, indices } = boxes(block);
  const rock = outcropOf(
    { positions, normals: positions, indices: Uint32Array.from(indices) },
    site,
  );
  const { latitude, longitude } = site;
  const nothing = Promise.resolve(null);
  const terrain = await surveyTerrain(
    latitude,
    longitude,
    STANDING,
    sea,
    nothing,
    Promise.resolve([rock]),
  );
  expect(terrain.elevationM).toBeCloseTo(4, 5);
  const look = lookoutOver(terrain.levels, null);
  const [east, off] = groundTrack(site, Math.PI / 2)(30);
  const ashore = look({ latitude: east, longitude: off }, STANDING, { withImagery: false });
  expect(ashore.elevationM).toBeCloseTo(0, 2);
  // 站得高，海平线便低一些
  expect(terrain.skyline.foot[0]).toBeLessThan(ashore.skyline.foot[0]);
});
