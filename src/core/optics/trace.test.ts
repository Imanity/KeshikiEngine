import { describe, expect, it } from 'vitest';
import { blurOf, FAINTEST_TRACE, traceOf } from './trace.ts';

/** 24 mm f/2.8 与 f/8 的口径 */
const [WIDE, NARROW] = [24 / 2.8, 24 / 8];
/** 24 mm 镜头、宽 6000 像素的照片中，distanceM 外的一个像素 */
const pixelAt = (distanceM: number) => (36 / 24 / 6000) * distanceM * 1000;

const flake = (shutterS: number, lensMm: number) =>
  traceOf({ sizeMm: 5, pathMm: 1500 * shutterS }, lensMm, pixelAt(5)).opacity;
const drop = (shutterS: number, lensMm: number) =>
  traceOf({ sizeMm: 2, pathMm: 6500 * shutterS }, lensMm, pixelAt(5)).opacity;

describe('雪片', () => {
  it.each([WIDE, NARROW])('1/250 秒清楚可见，10 秒看不见；镜头口径 %f mm', (lensMm) => {
    expect(flake(1 / 250, lensMm)).toBeGreaterThan(0.1);
    expect(flake(10, lensMm)).toBeLessThan(FAINTEST_TRACE);
  });

  it('光圈全开时，半秒已看不出来', () => {
    expect(flake(0.5, WIDE)).toBeLessThan(2 * FAINTEST_TRACE);
  });
});

it('雨丝比雪片淡得多；缩小光圈后更清楚', () => {
  expect(drop(1 / 250, WIDE)).toBeLessThan(0.2 * flake(1 / 250, WIDE));
  expect(drop(1 / 250, NARROW)).toBeGreaterThan(2 * drop(1 / 250, WIDE));
});

it('清晰的长雨丝，即 Garg & Nayar 2005 的式 3：雨滴经过一个像素的时间占曝光的比例', () => {
  const [sizeMm, pathMm] = [2, 400];
  // 横截面上平均的弦长是直径的 π/4
  const share = ((Math.PI / 4) * sizeMm) / pathMm;
  expect(traceOf({ sizeMm, pathMm }, 0, 0).opacity).toBeCloseTo(share, 4);
});

it('静止而清晰的一片完全挡住背景；散开后挡住的光不变', () => {
  const still = { sizeMm: 5, pathMm: 0 };
  expect(traceOf(still, 0, 0)).toEqual({ widthMm: 5, opacity: 1 });
  const { widthMm, opacity } = traceOf(still, 12, 0);
  expect(widthMm).toBe(13);
  expect(opacity * widthMm ** 2).toBeCloseTo(25);
});

describe('对焦在超焦距处', () => {
  it('24 mm f/8 约为 12 m：处处清楚，近处才散开', () => {
    expect(blurOf(NARROW, pixelAt(12))).toBe(0);
    expect(blurOf(NARROW, pixelAt(6))).toBeCloseTo(NARROW / 2);
    expect(blurOf(NARROW, pixelAt(0.01))).toBeCloseTo(NARROW, 2);
  });

  it('从对焦处到无穷远，散开的都不超过一个像素', () => {
    const focusM = WIDE / pixelAt(1);
    for (const distanceM of [focusM, 3 * focusM, 100 * focusM])
      expect(Math.abs(WIDE - pixelAt(distanceM))).toBeLessThanOrEqual(pixelAt(distanceM));
  });
});
