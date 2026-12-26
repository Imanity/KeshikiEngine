import { expect, it } from 'vitest';
import { airglowAt, QUIET_AIRGLOW_LUMINANCE, QUIET_SFU } from './airglow.ts';
import { STARLIGHT } from './sky-brightness.ts';
import { luminanceOf, luminanceToSurfaceBrightness } from './units.ts';

/** 天顶的亮度，mag/arcsec² */
const zenithV = (sfu?: number) =>
  luminanceToSurfaceBrightness(luminanceOf(airglowAt(sfu)) + STARLIGHT);

it('不知道射电流量时按活动低年，天顶为 22 等', () => {
  expect(airglowAt()).toEqual(airglowAt(QUIET_SFU));
  expect(luminanceOf(airglowAt())).toBeCloseTo(QUIET_AIRGLOW_LUMINANCE, 5);
  expect(zenithV()).toBeCloseTo(22, 1);
});

// Noll 等 2012 表 5 的模型：90、130、180 sfu 时 V 波段天顶为 22.0、21.8、21.6
it.each([
  [130, 21.8],
  [180, 21.6],
])('%d sfu 时天顶约 %d 等', (sfu, magnitude) => {
  expect(Math.abs(zenithV(sfu) - magnitude)).toBeLessThan(0.05);
});

it('超出观测的范围时不再外推', () => {
  expect(airglowAt(400)).toEqual(airglowAt(230));
  expect(airglowAt(0)).toEqual(airglowAt(65));
});
