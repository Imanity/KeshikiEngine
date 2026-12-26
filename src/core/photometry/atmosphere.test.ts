import { expect, it } from 'vitest';
import { atmosphereAt } from './atmosphere.ts';

const hazeOf = (visibilityM?: number, rainMmH?: number) =>
  atmosphereAt(500, undefined, visibilityM, rainMmH).haze[1];

it('没有雨时与不计雨完全相同', () => {
  expect(atmosphereAt(500, undefined, 8000, 0)).toEqual(atmosphereAt(500, undefined, 8000));
});

it('雨越大远山越淡；预报的能见度更低时以预报为准', () => {
  // 0.312 × 5^0.67 ≈ 0.917 每千米，能见度约 4.3 km
  expect(hazeOf(24_000, 5)).toBeCloseTo(0.917e-3, 5);
  expect(hazeOf(24_000, 20)).toBeGreaterThan(hazeOf(24_000, 5));
  expect(hazeOf(2000, 5)).toBeCloseTo(3.912 / 2000, 6);
});

it('多出的衰减只在能见度低于晴天时才有', () => {
  expect(atmosphereAt(500).mist).toEqual([0, 0, 0]);
  const { haze, mist } = atmosphereAt(500, undefined, 5000);
  mist.forEach((extra, i) => {
    expect(extra).toBeCloseTo(haze[i] - atmosphereAt(500).haze[i], 9);
  });
});
