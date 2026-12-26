import { describe, expect, it } from 'vitest';
import { fromHorizontal } from '../core/astro/horizontal.ts';
import { BuiltUpMap } from '../core/buildings/built-up.ts';
import { starsWashedOut } from '../core/buildings/lamps.ts';
import { RAD } from '../core/math/vec3.ts';
import { frameView } from '../core/optics/projection.ts';
import { packLights } from '../core/roads/street-lamps.ts';
import { flatSkyline, groundIndexAt } from '../core/terrain/skyline.ts';
import { bridgeSpan, nightViewShare, townShare } from './night-view.ts';

const SITE = { latitude: 35 * RAD, longitude: 139 * RAD, elevationM: 0 };
const VANTAGE = { ...SITE, eyeLevelM: 300 };

describe('以灯光为主的夜景', () => {
  it('俯瞰市区时算，望向另一侧的山时不算', () => {
    const map = new BuiltUpMap();
    // 北面 0.5–3 km 为街区
    for (let x = -3_000; x <= 3_000; x += 50)
      for (let y = 500; y <= 3_000; y += 50) map.add(x, y, 1_000);
    const buildings = { site: SITE, builtUp: map.finish() };
    const skyline = flatSkyline({ eyeHeightM: 300, refraction: true });
    const towards = (azimuth: number) =>
      [-25, -20, -15, -10, 10, 20].map((altitude) =>
        groundIndexAt(skyline, azimuth, altitude * RAD),
      );
    const share = (azimuth: number) => townShare(towards(azimuth), skyline, VANTAGE, buildings);
    expect(share(0)).toBeGreaterThan(0.4);
    expect(share(Math.PI)).toBe(0);
    expect(nightViewShare(share(0), 0)).toBe(1);
  });

  it('大桥按主缆的灯横跨画面的比例计', () => {
    const cable = Array.from({ length: 200 }, (_, i) => ({
      ...{ x: -500 + 5 * i, y: 1_000, z: 100 },
      ...{ candela: 60, tone: 1 },
    }));
    const lights = packLights(cable);
    const spanAt = (azimuth: number) =>
      bridgeSpan(
        lights,
        [0, 0, -50],
        frameView({ forward: fromHorizontal(azimuth, 0), fov: 70 * RAD, k: 0 }, 1.5, 1),
      );
    // 1 km 外的 1 km，约跨 53°
    expect(spanAt(0)).toBeGreaterThan(0.6);
    expect(spanAt(0)).toBeLessThan(0.8);
    expect(spanAt(180 * RAD)).toBe(0);
    expect(
      bridgeSpan(
        new Float32Array(),
        [0, 0, 0],
        frameView({ forward: [0, 1, 0], fov: 1, k: 0 }, 1, 1),
      ),
    ).toBe(0);
  });

  it('暗夜里照旧按星空曝光；小城的夜空则改按灯光', () => {
    expect(starsWashedOut(0.0005, 1)).toBe(0);
    expect(starsWashedOut(0.003, 0)).toBeLessThan(0.15);
    expect(starsWashedOut(0.003, 1)).toBe(1);
    expect(starsWashedOut(0.05, 0)).toBe(1);
  });
});
