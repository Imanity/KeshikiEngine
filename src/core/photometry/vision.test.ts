import { expect, it } from 'vitest';
import { surfaceBrightnessToLuminance } from './units.ts';
import { FIELD_FACTOR, thresholdIlluminance } from './vision.ts';

/** Crumey 2014 的零点：0 等星的照度为 2.54e-6 lx */
const limitingMagnitude = (surfaceBrightness: number) =>
  -2.5 *
  Math.log10(thresholdIlluminance(surfaceBrightnessToLuminance(surfaceBrightness)) / 2.54e-6);

it.each([20, 21, 22])('天空 %i 等/平方角秒时，极限星等与论文式 54 相符', (sky) => {
  const expected = 0.3834 * sky - 1.44 - 2.5 * Math.log10(FIELD_FACTOR);
  expect(Math.abs(limitingMagnitude(sky) - expected)).toBeLessThan(0.03);
});

it('白天只有最亮时的金星（−4 等以上）勉强可见', () => {
  expect(limitingMagnitude(3.5)).toBeLessThan(-3);
  expect(limitingMagnitude(3.5)).toBeGreaterThan(-4.9);
});

it('两段公式在分界处衔接', () => {
  const [below, above] = [7.07e-2, 7.09e-2].map(thresholdIlluminance);
  expect(above / below).toBeCloseTo(1, 1);
});
