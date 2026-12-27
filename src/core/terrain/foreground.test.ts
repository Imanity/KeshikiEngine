import { describe, expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { foregroundOver, type NearbyPatch, patchAround } from './foreground.ts';
import { groundTrack } from './geodesy.ts';
import { toMercator } from './mercator.ts';
import { computeSkyline, type ElevationLevel, FARTHEST_M, NEAREST_M, STANDING } from './skyline.ts';

const HOME = { latitude: 35 * RAD, longitude: 140 * RAD };
const [HOME_X] = toMercator(HOME.latitude, HOME.longitude);
/** 向东每米在墨卡托地图上走多远 */
const PER_M = toMercator(...groundTrack(HOME, Math.PI / 2)(1))[0] - HOME_X;

/** 20 m 高的台地，东边 50 m 外是 10 m 低的滩地；只随东西变化 */
const terrace = (x: number) => ((x - HOME_X) / PER_M < 50 ? 20 : 10);
const viewpoint = { ...HOME, elevationM: 20, ...STANDING };
const WIDE: NearbyPatch = [-300, -300, 300, 300];

describe('眼前的地面', () => {
  it('没有实测高程时，画成从脚下连到 100 m 处的平坡', () => {
    const groundAt = foregroundOver(terrace, viewpoint, null);
    expect(groundAt(0, 0)).toBeCloseTo(20);
    expect(groundAt(30, 0)).toBeCloseTo(17);
    expect(groundAt(-30, 0)).toBeCloseTo(20);
  });

  it('以实测高程铺过的一块照实画出，边缘渐变', () => {
    const groundAt = foregroundOver(terrace, viewpoint, WIDE);
    expect(groundAt(30, 0)).toBeCloseTo(20);
    expect(groundAt(60, 0)).toBeCloseTo(10);
    const edged = foregroundOver(terrace, viewpoint, [-300, -300, 40, 300]);
    expect(edged(10, 0)).toBeCloseTo(20);
    expect(edged(30, 0)).toBeCloseTo(18.5);
    expect(edged(40, 0)).toBeCloseTo(16);
  });

  it('取最近的一块；离眼前超过 100 m 的不算', () => {
    const patchAt = (westM: number, eastM: number) => {
      const [x, y] = toMercator(HOME.latitude, HOME.longitude);
      const [left, right] = [x + westM * PER_M, x + eastM * PER_M];
      return { left, right, top: y - 50 * PER_M, bottom: y + 50 * PER_M };
    };
    expect(patchAround(undefined, HOME)).toBeNull();
    expect(patchAround([patchAt(120, 300)], HOME)).toBeNull();
    const found = patchAround([patchAt(80, 300), patchAt(-200, -30)], HOME);
    [-200, -50, -30, 50].forEach((edge, i) => {
      expect(found?.[i]).toBeCloseTo(edge, 0);
    });
  });
});

describe('眼前有起伏时的天际线', () => {
  const plain: ElevationLevel[] = [
    { fromM: NEAREST_M, toM: FARTHEST_M, spacingM: 2_000, sample: () => 20 },
  ];
  /** 东边 40 m 处 6 m 高的土堤 */
  const bank = (east: number) => (Math.abs(east - 40) < 5 ? 26 : 20);
  const skyline = computeSkyline(viewpoint, plain, 360, bank);
  const flat = computeSkyline(viewpoint, plain, 360);

  it('比远处高的土堤抬高天际线，挡住后面的地面', () => {
    expect(skyline.top[90]).toBeCloseTo(Math.atan2(6 - STANDING.eyeHeightM, 36), 2);
    const column = Array.from({ length: 256 }, (_, row) => skyline.relief[row * 360 + 90]);
    expect(Math.max(...column)).toBe(0);
  });

  it('没有土堤的方向不变', () => {
    expect(skyline.top[270]).toBe(flat.top[270]);
    expect(skyline.relief[255 * 360 + 270]).toBe(flat.relief[255 * 360 + 270]);
  });
});
