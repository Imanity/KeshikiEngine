import { describe, expect, it } from 'vitest';
import { fromHorizontal } from '../astro/horizontal.ts';
import { RAD, type Vec3 } from '../math/vec3.ts';
import { atmosphereAt } from './atmosphere.ts';
import { NATURAL_SKY } from './light-pollution.ts';
import { skyLuminance } from './sky-brightness.ts';
import { luminanceToSurfaceBrightness, surfaceBrightnessToLuminance } from './units.ts';
import { zodiacalLight } from './zodiacal-light.ts';

const ZENITH: Vec3 = [0, 0, 1];
const PARANAL_M = 2635;

const conditions = (sunDeg: number, moonDeg = -60, moonMagnitude = -12.7) => ({
  ...atmosphereAt(PARANAL_M),
  elevationM: PARANAL_M,
  sun: { direction: fromHorizontal(0, sunDeg * RAD), magnitude: -26.74 },
  moon: { direction: fromHorizontal(2, moonDeg * RAD), magnitude: moonMagnitude },
  moonShadow: null,
  skyglow: null,
  clouds: null,
});

const zenithV = (...args: Parameters<typeof conditions>) =>
  luminanceToSurfaceBrightness(skyLuminance(ZENITH, conditions(...args))[1]);

describe('天空亮度', () => {
  it('无月暗夜天顶约 22 mag/arcsec²，由气辉、黄道光与暗星合成', () => {
    const [, airglow] = skyLuminance(ZENITH, conditions(-40));
    const faintStars = surfaceBrightnessToLuminance(24.4); // 高银纬处 Gaia 暗星的总亮度
    expect(luminanceToSurfaceBrightness(airglow + zodiacalLight(120, 90) + faintStars)).toBeCloseTo(
      22,
      1,
    );
  });

  // Patat 等 2006，表 1，V 波段实测拟合；太阳天顶距 95°–105°
  it.each([-5, -7, -9, -11, -13, -15])('太阳高度 %d° 时与帕瑞纳实测相差不到 0.9 等', (altitude) => {
    const x = -altitude - 5;
    const measured = 11.84 + 1.518 * x - 0.057 * x * x;
    expect(Math.abs(zenithV(altitude) - measured)).toBeLessThan(0.9);
  });

  it('晴天天顶为数千 cd/m²，且偏蓝', () => {
    const [r, g, b] = skyLuminance(ZENITH, conditions(50));
    expect(g).toBeGreaterThan(1000);
    expect(g).toBeLessThan(8000);
    expect(b / r).toBeGreaterThan(2);
  });

  it('暮光天顶为蓝色：臭氧吸收黄红光', () => {
    const [r, g, b] = skyLuminance(ZENITH, conditions(-6));
    expect(r).toBeLessThan(g);
    expect(b).toBeGreaterThan(2 * g);
  });

  it('满月使天空变亮 3 至 4.5 等，月落后恢复', () => {
    const brightening = luminanceToSurfaceBrightness(NATURAL_SKY) - zenithV(-40, 50);
    expect(brightening).toBeGreaterThan(3);
    expect(brightening).toBeLessThan(4.5);
    expect(zenithV(-40, -18)).toBeCloseTo(zenithV(-40), 1);
  });

  it('日出前后亮度连续', () => {
    for (let altitude = -18; altitude < 10; altitude += 0.1)
      expect(Math.abs(zenithV(altitude) - zenithV(altitude + 0.1))).toBeLessThan(0.15);
  });
});
