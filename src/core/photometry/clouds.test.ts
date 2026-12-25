import { expect, it } from 'vitest';
import { fromHorizontal } from '../astro/horizontal.ts';
import { RAD, type Vec3 } from '../math/vec3.ts';
import { cloudDepths, cloudRises } from '../weather/cloud-layers.ts';
import { atmosphereAt } from './atmosphere.ts';
import { cloudTransmission, shadeUnder, shroudUnder } from './clouds.ts';
import { buildSkyglow } from './light-pollution.ts';
import { type SkyConditions, skyLuminance } from './sky-brightness.ts';

const ELEVATION_M = 500;
const SITE = { latitude: 0.6, longitude: 2, elevationM: ELEVATION_M };
const conditions = (
  sunDeg: number,
  cover: Vec3 | null,
  lamps = 0,
  depths = cloudDepths(0),
): SkyConditions => ({
  ...atmosphereAt(ELEVATION_M),
  elevationM: ELEVATION_M,
  sun: { direction: fromHorizontal(1, sunDeg * RAD), magnitude: -26.7 },
  moon: { direction: fromHorizontal(4, -40 * RAD), magnitude: -11 },
  moonShadow: null,
  skyglow: lamps ? buildSkyglow(() => lamps, SITE) : null,
  clouds: cover && {
    cover,
    rises: cloudRises(ELEVATION_M),
    depths,
    shade: shadeUnder(cover, depths),
    // 晴天的漫射光约 1 万勒克斯，夜里约 5e-4 勒克斯
    skylight: sunDeg > 0 ? [1e4, 1e4, 1e4] : [5e-4, 5e-4, 5e-4],
    shroud: shroudUnder({ cover, depths }, 0, Math.sin(sunDeg * RAD), -1),
    ambient: [0, 0, 0],
    slab: null,
    lampsPassed: 1,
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

it('厚云与雨雪之下照不到日月，卷云之下仍照得到', () => {
  const under = (cover: Vec3, downfall = 0, sun = 0.8, moon = -1) =>
    shroudUnder({ cover, depths: cloudDepths(0) }, downfall, sun, moon);
  expect(under([0, 0, 0])).toBe(0);
  expect(under([1, 0, 0])).toBeGreaterThan(0.9);
  expect(under([0, 0, 1])).toBeLessThan(0.25);
  expect(under([0.2, 0, 0], 1)).toBe(1);
  // 光线越斜，穿过的云越厚；入夜后以月亮为准
  expect(under([0, 0, 1], 0, 0.05)).toBeGreaterThan(under([0, 0, 1]));
  expect(under([0, 0, 1], 0, -0.5, 0.8)).toBeCloseTo(under([0, 0, 1]));
});

it('没有云时与晴空完全相同', () => {
  expect(overhead(conditions(40, [0, 0, 0]))).toBeCloseTo(overhead(conditions(40, null)), 6);
});

it('白天阴天的云底为数千 cd/m²', () => {
  const luminance = overhead(conditions(45, [1, 0, 0]));
  expect(luminance).toBeGreaterThan(3000);
  expect(luminance).toBeLessThan(15000);
});

it('雨云白天比一般的云更暗，夜里反射的灯光更多', () => {
  const [plain, rainy] = [cloudDepths(0), cloudDepths(1)];
  const share = (sunDeg: number, lamps: number) =>
    overhead(conditions(sunDeg, [1, 0, 0], lamps, rainy)) /
    overhead(conditions(sunDeg, [1, 0, 0], lamps, plain));
  expect(share(45, 0)).toBeGreaterThan(0.4);
  expect(share(45, 0)).toBeLessThan(0.7);
  expect(share(-40, 5e-3)).toBeGreaterThan(1);
});

it('暗夜的云比天空更黑，城市上空的云比天空更亮', () => {
  expect(overhead(conditions(-40, [1, 0, 0]))).toBeLessThan(overhead(conditions(-40, null)));
  expect(overhead(conditions(-40, [1, 0, 0], 5e-3))).toBeGreaterThan(
    4 * overhead(conditions(-40, null, 5e-3)),
  );
});
