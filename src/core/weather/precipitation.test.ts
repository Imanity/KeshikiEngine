import { describe, expect, it } from 'vitest';
import { rainHaze } from '../photometry/atmosphere.ts';
import {
  dropSpeed,
  flakeSpeed,
  rainfall,
  rainSpectrum,
  SIZE_CLASSES,
  snowfall,
  snowSpectrum,
  waterOf,
} from './precipitation.ts';

type Spectrum = ReturnType<typeof rainSpectrum>;
const sumOf = (spectrum: Spectrum, value: (size: Spectrum[number]) => number) =>
  spectrum.reduce((sum, size) => sum + value(size) * size.count, 0);
const shadowOf = (spectrum: Spectrum) =>
  sumOf(spectrum, ({ sizeMm }) => (Math.PI / 4) * sizeMm ** 2) * 1e-6;

describe('雨', () => {
  it('末速度与 Atlas & Ulbrich 1977 的幂函数相符', () => {
    for (const sizeMm of [1, 2, 3, 4])
      expect(Math.abs(dropSpeed(sizeMm) / (3.78 * sizeMm ** 0.67) - 1)).toBeLessThan(0.1);
  });

  it.each([1, 5, 25])('每小时 %d 毫米：大小、个数与速度合起来，正是这么多雨', (rainMmH) => {
    expect(Math.abs(waterOf(rainSpectrum(rainMmH)) / rainMmH - 1)).toBeLessThan(0.25);
  });

  it('遮住的光与能见度所用的衰减相符：雨滴的消光截面是几何截面的两倍', () => {
    for (const rainMmH of [1, 5, 25]) {
      const extinction = 2 * shadowOf(rainSpectrum(rainMmH));
      expect(Math.abs(extinction / rainHaze(rainMmH) - 1)).toBeLessThan(0.25);
    }
  });
});

describe('雪', () => {
  it('落得比雨慢，每秒约一米', () => {
    expect(flakeSpeed(2)).toBeCloseTo(0.89, 2);
    expect(flakeSpeed(10)).toBeCloseTo(1.16, 2);
  });

  it.each([0.2, 0.7, 3.5])('每小时 %f 厘米：雪越大，遮住的光越多', (snowCmH) => {
    const spectrum = snowSpectrum(snowCmH);
    expect(waterOf(spectrum)).toBeCloseTo(snowCmH / 0.7);
    // 雪片只遮住一半时，消光截面恰为几何截面；3.912 / 能见度即衰减系数
    const visibilityM = 3.912 / shadowOf(spectrum);
    expect(visibilityM * snowCmH).toBeGreaterThan(250);
    expect(visibilityM * snowCmH).toBeLessThan(600);
  });
});

it('各档尺寸由小到大；雨雪越大，看得见的也越多', () => {
  const [drizzle, downpour] = [rainfall(0.5), rainfall(20)];
  const flurry = snowfall(0.2);
  if (!drizzle || !downpour || !flurry) throw new Error('应有雨雪');
  for (const { sizes } of [drizzle, downpour, flurry]) {
    expect(sizes).toHaveLength(SIZE_CLASSES);
    expect(sizes).toEqual(sizes.toSorted(([a], [b]) => a - b));
  }
  expect(downpour.thirdMoment).toBeGreaterThan(10 * drizzle.thirdMoment);
  expect(downpour.sizes[16][0]).toBeGreaterThan(drizzle.sizes[16][0]);
  expect(rainfall(0)).toBeNull();
  expect(snowfall(null)).toBeNull();
});

it('按立方加权的雨滴大小与解析解一致：每立方米的水量即 πN₀/Λ⁴', () => {
  const slope = 4.1 * 5 ** -0.21;
  // 截去 6 mm 以上的极少几滴
  expect((rainfall(5)?.thirdMoment ?? 0) * 1e9).toBeCloseTo((6 * 8000) / slope ** 4, -1);
});
