import { expect, it } from 'vitest';
import { ringSlopeVariance } from './rain-rings.ts';
import { slopeVariance } from './waves.ts';

/** 频率（Hz）→ 波数（1/m），重力毛细波 */
function wavenumber(frequency: number) {
  const squared = (2 * Math.PI * frequency) ** 2;
  let k = squared / 9.81;
  for (let n = 0; n < 40; n++)
    k -= (9.81 * k + 7.3e-5 * k ** 3 - squared) / (9.81 + 3 * 7.3e-5 * k ** 2);
  return k;
}

/** NASA RP-1322 的式 (1) 与图 5.3 */
function measuredVariance(rainMmH: number) {
  const peak = 7.18 - 0.004 * rainMmH;
  const width = (6.24 + 0.0005 * rainMmH) / peak;
  let [energy, slope] = [0, 0];
  for (let f = 0.05; f < 80; f += 0.05) {
    const density = Math.exp(-Math.PI * (Math.log(f / peak) / width) ** 2);
    energy += density;
    slope += density * wavenumber(f) ** 2;
  }
  return (0.0515e-6 * Math.sqrt(rainMmH) * slope) / energy;
}

it('与实测的频谱换算成的坡度相符', () => {
  for (const rain of [10, 20, 50, 100]) {
    const ratio = ringSlopeVariance(rain) / measuredVariance(rain);
    expect(ratio).toBeGreaterThan(0.95);
    expect(ratio).toBeLessThan(1.05);
  }
});

it('雨小时与雨量成正比，没有雨时为 0', () => {
  expect(ringSlopeVariance(0)).toBe(0);
  expect(ringSlopeVariance(2)).toBeCloseTo(2 * ringSlopeVariance(1));
});

it('大雨的水面相当于近 2 m/s 的风，不至于比海浪更粗糙', () => {
  expect(ringSlopeVariance(10)).toBeLessThan(slopeVariance(2));
  expect(ringSlopeVariance(10)).toBeGreaterThan(slopeVariance(1.5));
});
