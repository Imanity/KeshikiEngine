import { describe, expect, it } from 'vitest';
import { FAINTEST_TRACE } from '../optics/trace.ts';
import { type FallView, faintestDrawn } from './fall-budget.ts';
import { rainfall, snowfall } from './precipitation.ts';

const SNOW = { solidity: 0.5, fluff: 0.5 };
/** 24 mm f/8 的全画幅相机，1920×1080 */
const WIDE: FallView = {
  shutterS: 1 / 250,
  lensMm: 3,
  wind: [0, 0],
  forward: [0, 1, 0],
  pixelAngle: 7e-4,
  solidAngle: 1.4,
};
const faintestOf = (snowCmH: number, view: Partial<FallView> = {}) => {
  const fall = snowfall(snowCmH);
  if (!fall) throw new Error('没有雪');
  return faintestDrawn(fall, SNOW, { ...WIDE, ...view });
};

describe('雨雪的取舍', () => {
  it('短快门下 2 万片全画', () => {
    expect(faintestOf(1)).toBe(FAINTEST_TRACE);
  });

  it('拖得越长、雪越大，省去的越多', () => {
    const long = faintestOf(2, { shutterS: 1 / 15 });
    expect(long).toBeGreaterThan(FAINTEST_TRACE);
    expect(faintestOf(5, { shutterS: 1 / 15 })).toBeGreaterThan(long);
  });

  it('横风拖长痕迹，顺着视线的风不会', () => {
    const shareOf = (wind: [number, number]) => faintestOf(2, { shutterS: 1 / 15, wind });
    expect(shareOf([15, 0])).not.toBe(shareOf([0, 0]));
    expect(shareOf([0, 15])).toBe(shareOf([0, 0]));
  });

  it('省去后仍留下最浓的', () => {
    const rain = rainfall(40);
    if (!rain) throw new Error('没有雨');
    const view = { ...WIDE, lensMm: 0, shutterS: 1 / 60 };
    expect(faintestDrawn(rain, { solidity: 1, fluff: 0 }, view)).toBeLessThan(0.05);
  });
});
