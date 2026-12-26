import { expect, it } from 'vitest';
import { fromHorizontal } from '../astro/horizontal.ts';
import { dot, RAD, type Vec3 } from '../math/vec3.ts';
import {
  atmosphereAt,
  forwardGlow,
  MAGNITUDES_PER_DEPTH,
  mixParticles,
  SEA_LEVEL_EXTINCTION,
} from './atmosphere.ts';
import { multipleScattering, scatteredLight, toSrgb } from './scattering.ts';

/** 太阳在正北；relative 为视线与太阳方位之差 */
function skyAt(altitude: number, relative: number, sun: number, dustDepth: number) {
  const view = fromHorizontal(relative * RAD, altitude * RAD);
  const source = fromHorizontal(0, sun * RAD);
  return scatteredLight({
    altitude: 0,
    sinView: view[2],
    sinSource: source[2],
    cosAngle: dot(view, source),
    particles: mixParticles(1, dustDepth),
  });
}

// 参考值由独立的光子模拟得到：平行平面，瑞利散射与标准大气的颗粒物之外另有光学厚度 2 的沙尘，
// 地面反照率 0.15，各 100,000 个光子。模拟不计臭氧，此处另乘它对直射光的吸收
it.each<[sun: number, altitude: number, relative: number, simulated: Vec3]>([
  [60, 90, 0, [0.2021, 0.1927, 0.1752]],
  [60, 30, 180, [0.0484, 0.0486, 0.0509]],
  [60, 30, 90, [0.083, 0.0809, 0.0769]],
  [30, 90, 0, [0.0454, 0.0453, 0.0443]],
  [30, 30, 180, [0.0291, 0.0298, 0.0307]],
  [30, 30, 90, [0.051, 0.0483, 0.0441]],
])(
  '沙尘天，太阳高 %d°，仰角 %d°、相对方位 %d° 处接近光子模拟',
  (sun, altitude, relative, simulated) => {
    const ozone = SEA_LEVEL_EXTINCTION.ozone.map((k) =>
      Math.exp(-k / MAGNITUDES_PER_DEPTH / Math.sin(sun * RAD)),
    );
    const expected = toSrgb(simulated.map((v, i) => v * ozone[i]) as Vec3);
    const actual = skyAt(altitude, relative, sun, 2);
    // 颜色比亮度准：蓝与红之比相差不到两成，亮度相差不到四成半
    expect(Math.abs(actual[2] / actual[0] / (expected[2] / expected[0]) - 1)).toBeLessThan(0.2);
    expect(Math.abs(actual[1] / expected[1] - 1)).toBeLessThan(0.45);
  },
);

// 同一模拟在太阳近旁的亮度。沙尘的光晕最难算准，只求相差不到一倍
it.each<[sun: number, altitude: number, relative: number, simulated: number]>([
  [60, 65, 0, 0.986],
  [60, 60, 25, 0.605],
  [30, 35, 0, 0.481],
  [30, 30, 25, 0.227],
  [15, 20, 0, 0.0982],
  [15, 15, 25, 0.0535],
])(
  '沙尘天，太阳高 %d° 时，仰角 %d°、相对方位 %d° 处光晕的亮度',
  (sun, altitude, relative, simulated) => {
    const ozone = Math.exp(
      -SEA_LEVEL_EXTINCTION.ozone[1] / MAGNITUDES_PER_DEPTH / Math.sin(sun * RAD),
    );
    const ratio = skyAt(altitude, relative, sun, 2)[1] / (simulated * ozone);
    expect(ratio).toBeGreaterThan(0.7);
    expect(ratio).toBeLessThan(2);
  },
);

it('沙尘越浓，天空越黄', () => {
  const blueness = [0, 0.3, 1, 3].map((depth) => {
    const [r, , b] = skyAt(60, 120, 40, depth);
    return b / r;
  });
  expect(blueness).toEqual([...blueness].sort((a, b) => b - a));
  expect(blueness[0]).toBeGreaterThan(2);
  expect(blueness[3]).toBeLessThan(1);
});

it('没有沙尘时与标准大气相同，沙尘极少时与之相接', () => {
  const { extinction, dimming, scattering, diffusing } = mixParticles(2, 0);
  expect(extinction).toEqual([2, 2, 2]);
  expect(dimming).toEqual(extinction);
  expect(diffusing).toEqual(scattering);
  expect(forwardGlow(0.5, atmosphereAt(0))).toEqual([0, 0, 0]);
  const [clear, trace] = [0, 1e-4].map((depth) => multipleScattering(depth).data);
  trace.forEach((value, i) => {
    expect(value).toBeCloseTo(clear[i], 2);
  });
});

it('比最浓的一档更浓时不再外推', () => {
  expect(multipleScattering(9).data).toEqual(multipleScattering(4).data);
});
