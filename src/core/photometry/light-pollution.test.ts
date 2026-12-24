import { expect, it } from 'vitest';
import { fromHorizontal } from '../astro/horizontal.ts';
import { RAD } from '../math/vec3.ts';
import {
  bortleOf,
  buildSkyglow,
  fromSqm,
  NATURAL_SKY,
  overcastLuminance,
  sampleSky,
  toSqm,
} from './light-pollution.ts';
import { luminanceOf } from './units.ts';

const SITE = { latitude: 31 * RAD, longitude: 102.9 * RAD, elevationM: 1000 };
const glowAt = (glow: ReturnType<typeof buildSkyglow>, azimuthDeg: number, altitudeDeg: number) =>
  luminanceOf(sampleSky(glow.sky, fromHorizontal(azimuthDeg * RAD, altitudeDeg * RAD)));

it('SQM 与亮度可以互换，没有光污染时为 22', () => {
  expect(toSqm(0)).toBeCloseTo(22, 6);
  expect(toSqm(fromSqm(18.5))).toBeCloseTo(18.5, 6);
  expect(fromSqm(22.3)).toBe(0);
});

it('Bortle 等级按对照表的界限划分', () => {
  expect([22, 21.7, 21, 19.5, 18.2, 17].map(bortleOf)).toEqual(['1', '2', '4', '5', '7', '8–9']);
});

it('灯光均匀时，天顶还原图集的数值，越低越亮', () => {
  const glow = buildSkyglow(() => 1e-3, SITE);
  expect(glowAt(glow, 0, 90)).toBeCloseTo(1e-3, 5);
  expect(glowAt(glow, 0, 30)).toBeGreaterThan(1.5e-3);
  expect(glowAt(glow, 0, 10)).toBeGreaterThan(glowAt(glow, 0, 30));
});

it('朝向远处城市的低空更亮', () => {
  // 正东约 100 km 处半径约 20 km 的城市
  const [east, south] = [1.05 * RAD, 0.2 * RAD];
  const city = buildSkyglow(
    ({ latitude, longitude }) =>
      Math.hypot(latitude - SITE.latitude, longitude - SITE.longitude - east) < south ? 0.01 : 1e-5,
    SITE,
  );
  expect(glowAt(city, 90, 5)).toBeGreaterThan(5 * glowAt(city, 270, 5));
  expect(glowAt(city, 90, 80)).toBeCloseTo(glowAt(city, 270, 80), 5);
});

it('云层对城市夜空的放大与 Kyba 等 2011 在柏林的测量一致', () => {
  const factor = (artificial: number) => overcastLuminance(artificial) / (artificial + NATURAL_SKY);
  expect(factor(2.32e-3)).toBeGreaterThan(9);
  expect(factor(2.32e-3)).toBeLessThan(11.5);
  expect(factor(2.83e-4)).toBeGreaterThan(2.5);
  expect(factor(2.83e-4)).toBeLessThan(3.4);
});
