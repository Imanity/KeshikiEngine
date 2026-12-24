import { describe, expect, it } from 'vitest';
import { colorIndexToTemperature, temperatureToLinearRgb } from './star-color.ts';
import { magnitudeToIlluminance, surfaceBrightnessToLuminance } from './units.ts';

describe('光度单位', () => {
  it('暗夜天顶 22 mag/arcsec² 约为 1.7e-4 cd/m²', () => {
    expect(surfaceBrightnessToLuminance(22)).toBeCloseTo(1.71e-4, 6);
  });
  it('0 等星照度约为 2.54e-6 lx，每 5 等差 100 倍', () => {
    expect(magnitudeToIlluminance(0) * 1e6).toBeCloseTo(2.54, 2);
    expect(magnitudeToIlluminance(0) / magnitudeToIlluminance(5)).toBeCloseTo(100, 6);
  });
});

describe('恒星颜色', () => {
  it('太阳 B−V 0.65 约为 5800 K', () => {
    expect(Math.abs(colorIndexToTemperature(0.65) - 5800)).toBeLessThan(100);
  });
  it('蓝星偏蓝，红星偏红，亮度均为 1', () => {
    const [blue, red] = [-0.2, 1.8].map((bv) =>
      temperatureToLinearRgb(colorIndexToTemperature(bv)),
    );
    expect(blue[2]).toBeGreaterThan(blue[0]);
    expect(red[0]).toBeGreaterThan(red[2]);
    for (const [r, g, b] of [blue, red])
      expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeCloseTo(1, 1);
  });
});
