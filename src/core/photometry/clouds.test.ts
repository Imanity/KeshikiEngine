import { expect, it } from 'vitest';
import { fromHorizontal } from '../astro/horizontal.ts';
import { RAD, type Vec3 } from '../math/vec3.ts';
import { cloudRises } from '../weather/cloud-layers.ts';
import { atmosphereAt } from './atmosphere.ts';
import { cloudTransmission, shadeUnder } from './clouds.ts';
import { buildSkyglow } from './light-pollution.ts';
import { type SkyConditions, skyLuminance } from './sky-brightness.ts';

const ELEVATION_M = 500;
const SITE = { latitude: 0.6, longitude: 2, elevationM: ELEVATION_M };
const conditions = (sunDeg: number, cover: Vec3 | null, lamps = 0): SkyConditions => ({
  ...atmosphereAt(ELEVATION_M),
  elevationM: ELEVATION_M,
  sun: { direction: fromHorizontal(1, sunDeg * RAD), magnitude: -26.7 },
  moon: { direction: fromHorizontal(4, -40 * RAD), magnitude: -11 },
  moonShadow: null,
  skyglow: lamps ? buildSkyglow(() => lamps, SITE) : null,
  clouds: cover && {
    cover,
    rises: cloudRises(ELEVATION_M),
    shade: shadeUnder(cover),
    // 晴天的漫射光约 1 万勒克斯，夜里约 5e-4 勒克斯
    skylight: sunDeg > 0 ? [1e4, 1e4, 1e4] : [5e-4, 5e-4, 5e-4],
  },
});
const overhead = (sky: SkyConditions) => skyLuminance(fromHorizontal(3, 60 * RAD), sky)[1];

// 参考值由独立的光子模拟得到：平行平面、无吸收、不对称因子 0.85，各 40,000 个光子
it.each([
  [3, 0.6, 0.702],
  [6, 0.6, 0.547],
  [12, 1, 0.521],
  [12, 0.3, 0.286],
  [25, 0.6, 0.243],
])('光学厚度 %d、入射余弦 %d 时的透过率接近光子模拟', (depth, cosine, expected) => {
  expect(Math.abs(cloudTransmission(depth, cosine) - expected)).toBeLessThan(0.05);
});

it('没有云时与晴空完全相同', () => {
  expect(overhead(conditions(40, [0, 0, 0]))).toBeCloseTo(overhead(conditions(40, null)), 6);
});

it('白天阴天的云底为数千 cd/m²', () => {
  const luminance = overhead(conditions(45, [1, 0, 0]));
  expect(luminance).toBeGreaterThan(3000);
  expect(luminance).toBeLessThan(15000);
});

it('暗夜的云比天空更黑，城市上空的云比天空更亮', () => {
  expect(overhead(conditions(-40, [1, 0, 0]))).toBeLessThan(overhead(conditions(-40, null)));
  expect(overhead(conditions(-40, [1, 0, 0], 5e-3))).toBeGreaterThan(
    4 * overhead(conditions(-40, null, 5e-3)),
  );
});
