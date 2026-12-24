import { expect, it } from 'vitest';
import { H_ALPHA_RESPONSE } from './h-alpha.ts';
import { luminanceOf, surfaceBrightnessToLuminance } from './units.ts';

const NIGHT_SKY = surfaceBrightnessToLuminance(22);
/** 巴纳德环东侧的强度，瑞利；NSNS 与 Finkbeiner 2003 一致 */
const BARNARD_LOOP = 220;

it('肉眼所见的亮度与由光子能量、光视效率直接算出的一致', () => {
  // 1 R 在 656.28 nm 为 2.409e-10 W·m⁻²·sr⁻¹（Finkbeiner 2003 的定义），V(λ) = 0.0763
  const luminance = 683 * 2.409e-10 * 0.0763;
  expect(luminanceOf(H_ALPHA_RESPONSE.eye) / luminance).toBeCloseTo(1, 1);
});

it('改机后 Hα 约增强到 2–3 倍，窄带合成再增强十余倍', () => {
  const { stock, modified, narrowband } = H_ALPHA_RESPONSE;
  expect(modified[0] / stock[0]).toBeGreaterThan(2);
  expect(modified[0] / stock[0]).toBeLessThan(3);
  expect(narrowband[0] / modified[0]).toBeGreaterThan(10);
  expect(narrowband[0] / modified[0]).toBeLessThan(20);
});

it('巴纳德环：普通相机与改机都远暗于夜空，窄带合成才明显亮于夜空', () => {
  const contrast = (response: number) => (response * BARNARD_LOOP) / NIGHT_SKY;
  expect(contrast(H_ALPHA_RESPONSE.stock[0])).toBeLessThan(0.12);
  expect(contrast(H_ALPHA_RESPONSE.modified[0])).toBeLessThan(0.3);
  expect(contrast(H_ALPHA_RESPONSE.narrowband[0])).toBeGreaterThan(2);
});
