import { expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { terrainTiles } from './elevation-map.ts';
import { distanceBetween, groundTrack } from './geodesy.ts';
import { tileKey } from './imagery-tiles.ts';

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
