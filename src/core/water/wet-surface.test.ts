import { expect, it } from 'vitest';
import { WATER_FILM, wetAlbedo } from './wet-surface.ts';

it('一般的地面湿润后，反照率约减半', () => {
  expect(wetAlbedo(0.14)).toBeCloseTo(0.073, 3);
  expect(wetAlbedo(0.18)).toBeCloseTo(0.095, 3);
});

it('越亮的表面变暗的比例越小，因此湿润后颜色更浓', () => {
  expect(wetAlbedo(0.3) / 0.3).toBeGreaterThan(wetAlbedo(0.05) / 0.05);
});

it('不吸收光的表面只损失水面反射掉的部分', () => {
  // 进入水膜的光最终全部射出
  expect(wetAlbedo(1)).toBeCloseTo(WATER_FILM.passed / (1 - WATER_FILM.trapped));
  expect(wetAlbedo(1)).toBeGreaterThan(0.93);
  expect(wetAlbedo(1)).toBeLessThan(0.94);
});
