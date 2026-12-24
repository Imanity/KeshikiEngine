import { describe, expect, it } from 'vitest';
import {
  earthshineLuminance,
  fullDiscLuminance,
  lambertPhase,
  lommelSeeligerPhase,
} from './discs.ts';

describe('圆面亮度', () => {
  it('满月约 3000–6000 cd/m²，太阳约 1.6–2.0e9 cd/m²', () => {
    const radius = (15.54 / 60) * (Math.PI / 180);
    const moon = fullDiscLuminance(-12.74, radius, 1);
    expect(moon).toBeGreaterThan(3000);
    expect(moon).toBeLessThan(6000);
    const sun = fullDiscLuminance(-26.74, 0.00465, 1);
    expect(sun).toBeGreaterThan(1.6e9);
    expect(sun).toBeLessThan(2.1e9);
  });

  it('相位函数在满相为 1、新相为 0，中间递减', () => {
    for (const phase of [lommelSeeligerPhase, lambertPhase]) {
      expect(phase(0)).toBeCloseTo(1, 4);
      expect(phase(Math.PI - 1e-3)).toBeLessThan(1e-3);
      expect(phase(1)).toBeGreaterThan(phase(2));
    }
    // 四分之一相位处朗伯球的理论值为 1/π
    expect(lambertPhase(Math.PI / 2)).toBeCloseTo(1 / Math.PI, 6);
  });

  it('新月时地照约 13 等/平方角秒，满月时消失', () => {
    const magnitude = -2.5 * Math.log10(earthshineLuminance(Math.PI) / 1.08e5);
    expect(magnitude).toBeGreaterThan(12);
    expect(magnitude).toBeLessThan(14);
    expect(earthshineLuminance(0)).toBeCloseTo(0, 9);
  });
});
