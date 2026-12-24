import { describe, expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { fromHorizontal, toHorizontal } from './horizontal.ts';
import { airDensityAt, airDensityRatio, applyRefraction, refraction } from './refraction.ts';

describe('大气折射', () => {
  it('Meeus 例 16.a：真高度 33′14.76″ 处折射为 24.618′', () => {
    const trueAltitude = (33 + 14.76 / 60) / 60;
    expect((refraction(trueAltitude * RAD, 1) / RAD) * 60).toBeCloseTo(24.618, 2);
  });
  it('天顶几乎无折射，方位不变', () => {
    expect(Math.abs(refraction(90 * RAD, 1) / RAD) * 3600).toBeLessThan(1);
    const [azimuth, altitude] = toHorizontal(applyRefraction(fromHorizontal(1, 0.1), 1));
    expect(azimuth).toBeCloseTo(1, 12);
    expect(altitude).toBeCloseTo(0.1 + refraction(0.1, 1), 12);
  });
  it('海拔 5000 m 的空气密度约为海平面的 60%', () => {
    expect(airDensityRatio(5000)).toBeCloseTo(0.601, 2);
  });
  it('不计折射时方向不变', () => {
    const site = { latitude: 0, longitude: 0, elevationM: 0 };
    expect(airDensityAt(site)).toBe(1);
    const direction = fromHorizontal(1, 0.01);
    const straight = applyRefraction(direction, airDensityAt({ ...site, refraction: false }));
    straight.forEach((value, i) => {
      expect(value).toBeCloseTo(direction[i], 14);
    });
  });
});
