import { describe, expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import {
  AURORA_TOP_KM,
  auroraAltitude,
  auroraView,
  ovalBoundary,
  VISIBLE_ALTITUDE,
  viewArc,
} from './oval.ts';

const boundary = (kp: number, mlt: number) => ovalBoundary(kp, mlt) / RAD;
const at = (latitude: number, longitude: number) => ({
  latitude: latitude * RAD,
  longitude: longitude * RAD,
});
const LONDON = at(51.5, -0.13);
const NIGHT = Date.UTC(2026, 10, 11);

describe('极光带的边界', () => {
  it('与 Carbary 2005 的拟合一致，缺测的时段由两侧插值', () => {
    expect(boundary(0, 0)).toBeCloseTo(67.22, 9);
    expect(boundary(5, 0)).toBeCloseTo(67.22 - 1.89 * 5, 9);
    expect(boundary(3, 11)).toBeCloseTo((76.44 - 2.63 * 3 + 84.18 - 3.09 * 3) / 2, 9);
    expect(boundary(3, 23.5)).toBeCloseTo((67.56 - 1.88 * 3 + 67.22 - 1.89 * 3) / 2, 9);
  });

  it('地磁活动越强越靠近赤道，随时间连续', () => {
    for (let mlt = 0; mlt < 24; mlt += 0.25) {
      for (let kp = 0; kp < 9; kp++) expect(boundary(kp + 1, mlt)).toBeLessThan(boundary(kp, mlt));
      expect(Math.abs(boundary(4, mlt + 0.25) - boundary(4, mlt))).toBeLessThan(2.5);
    }
  });

  // NOAA 地磁暴分级的说明：极光曾低至地磁纬度约 55°（Kp 6）、50°（Kp 7）、45°（Kp 8）
  it.each([
    [6, 55],
    [7, 50],
    [8, 45],
  ])('Kp %d 时，最低看得到的纬度与 NOAA 的说明相符', (kp, latitude) => {
    expect(boundary(kp, 0) - viewArc(VISIBLE_ALTITUDE) / RAD).toBeLessThanOrEqual(latitude);
    expect(boundary(kp, 0) + 1).toBeGreaterThanOrEqual(latitude);
  });
});

describe('能否看到', () => {
  it('200 km 高的顶，在约 10° 之外高出地平线 5°', () => {
    expect(auroraAltitude(AURORA_TOP_KM, 0)).toBeCloseTo(Math.PI / 2, 9);
    const arc = viewArc(VISIBLE_ALTITUDE);
    expect(arc / RAD).toBeCloseTo(10, 0);
    expect(auroraAltitude(AURORA_TOP_KM, arc)).toBeCloseTo(VISIBLE_ALTITUDE, 9);
  });

  it('特罗姆瑟在头顶，东京最强时也看不到', () => {
    expect(auroraView(at(69.65, 18.96), NIGHT, 3)).toMatchObject({ kind: 'overhead', neededKp: 0 });
    expect(auroraView(at(35.68, 139.77), NIGHT, 9)).toMatchObject({ kind: 'none', neededKp: null });
  });

  it('伦敦随地磁活动增强，由看不到、贴近地平线到低空', () => {
    const views = [3, 5, 7].map((kp) => auroraView(LONDON, NIGHT, kp));
    expect(views.map(({ kind }) => kind)).toEqual(['none', 'horizon', 'low']);
    expect(views[0].neededKp).toBeGreaterThan(3);
    expect(views[0].neededKp).toBeLessThanOrEqual(5);
  });

  it('北半球大致朝北，南半球大致朝南', () => {
    expect(Math.cos(auroraView(LONDON, NIGHT, 5).azimuth)).toBeGreaterThan(0.5);
    expect(Math.cos(auroraView(at(-42.88, 147.33), NIGHT, 7).azimuth)).toBeLessThan(-0.5);
  });
});
