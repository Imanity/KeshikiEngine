import { expect, it } from 'vitest';
import { atmosphereAt, hazeDepth, particlesOf, visibilityThrough } from './atmosphere.ts';

it('能见度与颗粒物的光学厚度可以互相换算，标准大气约 40 km', () => {
  expect(visibilityThrough()).toBeGreaterThan(35_000);
  expect(visibilityThrough()).toBeLessThan(45_000);
  for (const visibilityM of [12_000, 20_000, 60_000])
    expect(visibilityThrough(hazeDepth(visibilityM))).toBeCloseTo(visibilityM, 3);
});

it('山顶按标准大气的能见度换回去，仍是标准大气', () => {
  const peakM = 3776;
  const depth = hazeDepth(visibilityThrough(undefined, peakM));
  const { aerosol } = atmosphereAt(peakM, particlesOf(depth, 0, peakM));
  expect(aerosol[1] / atmosphereAt(peakM).aerosol[1]).toBeCloseTo(1, 1);
  expect(visibilityThrough(undefined, peakM)).toBeGreaterThan(150_000);
});

it('再浓也不超过天空颜色还可信的程度，再清也不为负', () => {
  expect(hazeDepth(5000)).toBe(0.6);
  expect(hazeDepth(1e6)).toBe(0);
});
