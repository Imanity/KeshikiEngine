import { expect, it } from 'vitest';
import { createWaves, inlandWavenumber, slopeVariance, steadyShare } from './waves.ts';

it('各波坡度的方差合计等于 Cox 与 Munk 的实测', () => {
  for (const wind of [3, 6, 12]) {
    const total = createWaves(wind, 1).reduce((sum, { slope }) => sum + slope ** 2 / 2, 0);
    expect(total).toBeCloseTo(0.00512 * wind, 6);
  }
  expect(slopeVariance(0.5)).toBe(0);
});

it('有效波高与充分成长的风浪相当：0.21 U²/g', () => {
  for (const wind of [5, 10]) {
    const variance = createWaves(wind, 0).reduce(
      (sum, { slope, k }) => sum + (slope / Math.hypot(...k)) ** 2 / 2,
      0,
    );
    const ratio = (4 * Math.sqrt(variance)) / ((0.21 * wind ** 2) / 9.81);
    expect(ratio).toBeGreaterThan(0.6);
    expect(ratio).toBeLessThan(1.7);
  }
});

it('湖上的浪比海上的短', () => {
  const wavelength = (2 * Math.PI) / inlandWavenumber(6);
  expect(wavelength).toBeGreaterThan(3);
  expect(wavelength).toBeLessThan(10);
});

it('快门越长，波纹越平滑', () => {
  const [longest] = createWaves(6, 0);
  expect(steadyShare(longest, 1 / 500)).toBeGreaterThan(0.99);
  expect(steadyShare(longest, 20)).toBeLessThan(0.1);
});
