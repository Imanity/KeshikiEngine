import { describe, expect, it } from 'vitest';
import { fromHorizontal } from '../astro/horizontal.ts';
import { RAD } from '../math/vec3.ts';
import { frameView } from '../optics/projection.ts';
import { flatSkyline, STANDING } from '../terrain/skyline.ts';
import { daylitWalls, type Sun } from './daylit-walls.ts';
import { FACADE, WALL_STRIDE } from './massing.ts';
import { silhouetteOf } from './silhouette.ts';
import { type WallPatch, wallsInView } from './walls-in-view.ts';

type Wall = [ax: number, ay: number, bx: number, by: number, top: number];

/** 眼睛在街心，离地 2 m */
const street = (...walls: Wall[]) => {
  const data = new Float32Array(walls.length * WALL_STRIDE);
  walls.forEach(([ax, ay, bx, by, top], i) => {
    const at = i * WALL_STRIDE;
    data.set([ax, ay, bx, by, -14, top, top], at);
    data[at + 10] = -2;
  });
  const tints = new Uint8Array(walls.length * 4).map((_, i) => (i % 4 === 3 ? FACADE.windows : 0));
  return silhouetteOf(0, {
    walls: data,
    wallTints: tints,
    wallOwners: new Uint32Array(walls.length),
  });
};
const NORTH: Wall = [-300, 10, 300, 10, 20];
const SOUTH: Wall = [300, -10, -300, -10, 20];

const SKYLIGHT = 15_000;
const sunAt = (azimuth: number, altitude: number, illuminance = 90_000): Sun => ({
  azimuth: azimuth * RAD,
  altitude: altitude * RAD,
  angularRadius: 0.2666 * RAD,
  illuminance,
});
/** 北面的墙上，某一方位与高度处 */
const spot = (azimuth: number, heightM: number): WallPatch[] => {
  const altitude = Math.atan2(heightM, 10 / Math.cos(azimuth * RAD));
  return [{ azimuth: azimuth * RAD, altitude, span: 0.001, share: 0.1 }];
};
const looking = (azimuth: number, altitude = 10) =>
  frameView(
    { forward: fromHorizontal(azimuth * RAD, altitude * RAD), fov: 50 * RAD, k: 1 },
    900,
    600,
  );

describe('日光下的墙面', () => {
  const both = street(NORTH, SOUTH);
  const brightness = (heightM: number, sun: Sun, silhouette = both, azimuth = 0.1) =>
    daylitWalls(spot(azimuth, heightM), silhouette, SKYLIGHT, sun).luminance;

  it('对面的楼投下影子：日高 30°、街宽 20 m 时，影子的边缘比楼顶低 11.5 m', () => {
    const [sun, none] = [sunAt(180, 30), sunAt(180, 30, 0)];
    expect(brightness(7, sun)).toBeCloseTo(brightness(7, none), 5);
    // 竖直的墙面受光：0.35 × 90000 × cos 30° / π
    expect(brightness(10, sun) - brightness(10, none)).toBeCloseTo(8683, -1);
  });

  it('背着太阳的墙只有天光', () => {
    expect(brightness(10, sunAt(0, 60))).toBeCloseTo(brightness(10, sunAt(0, 60, 0)), 5);
  });

  it('日光由街口斜射进来：绕过路口那栋楼的正面后已升高，不受它遮挡', () => {
    // 路口的楼正面朝西，由方位 103° 起；日光由它的北侧经过
    const corner: Wall = [24, -5.5, 24, -60, 11];
    const [sun, none] = [sunAt(115, 19), sunAt(115, 19, 0)];
    const [open, closed] = [street(NORTH, corner), street(NORTH, [24, 9, 24, -60, 11])];
    expect(brightness(1, sun, open, 40)).toBeGreaterThan(1.5 * brightness(1, none, open, 40));
    expect(brightness(1, sun, closed, 40)).toBeCloseTo(brightness(1, none, closed, 40), 5);
  });

  it('日光几乎贴着墙面时，墙不会挡住自己', () => {
    const alone = street(NORTH);
    for (let azimuth = 70; azimuth < 86; azimuth += 0.3) {
      const [sun, none] = [sunAt(97, 10), sunAt(97, 10, 0)];
      expect(brightness(5, sun, alone, azimuth)).toBeGreaterThan(
        1.3 * brightness(5, none, alone, azimuth),
      );
    }
  });

  it('日光贴着墙面时，远处高楼的影子扫过整面墙要经过太阳移动一个直径的时间', () => {
    // 北墙受光很斜，墙面几乎落在同一条光线上；高楼在 300 m 外，影子的边缘正好经过
    const row = street(NORTH, [297, -40, 297, -80, 200]);
    const walls = wallsInView(looking(0), row, flatSkyline(STANDING));
    // 每帧 10 秒，太阳约移动 0.04°
    const passing = Array.from({ length: 200 }, (_, i) => {
      const { luminance } = daylitWalls(walls, row, SKYLIGHT, sunAt(94 + i * 0.04, 12));
      return Math.log2(luminance);
    });
    const change = Math.max(...passing) - Math.min(...passing);
    expect(change).toBeGreaterThan(0.5);
    const steps = passing.slice(1).map((value, i) => Math.abs(value - passing[i]));
    // 轮廓的一列宽 0.25°，太阳移过它约要 6 帧
    expect(Math.max(...steps)).toBeLessThan(change / 5);
  });

  it('墙占满画面时完全以它为准，入夜后不计', () => {
    const wall = street([-300, 10, 300, 10, 200]);
    const walls = wallsInView(looking(0, 30), wall, flatSkyline(STANDING));
    expect(daylitWalls(walls, wall, SKYLIGHT, sunAt(180, 30)).share).toBeGreaterThan(0.95);
    expect(daylitWalls(walls, wall, 1, sunAt(180, -8, 0)).share).toBe(0);
  });

  it('转动视线、太阳移动时，亮度与比例都逐渐变化', () => {
    const row = street(NORTH, [10, -30, -40, -30, 15]);
    const plain = flatSkyline(STANDING);
    const metered = (azimuth: number, sun: Sun) => {
      const walls = wallsInView(looking(azimuth), row, plain);
      const { share, luminance } = daylitWalls(walls, row, SKYLIGHT, sun);
      // 其余部分按晴天的天空计
      return Math.log2(4000) + (share > 0 ? share * Math.log2(luminance / 4000) : 0);
    };
    const steady = (values: number[]) =>
      Math.max(...values.slice(1).map((value, i) => Math.abs(value - values[i])));
    const turning = Array.from({ length: 360 }, (_, i) => metered(i, sunAt(150, 25)));
    expect(steady(turning)).toBeLessThan(0.15);
    const passing = Array.from({ length: 400 }, (_, i) => metered(20, sunAt(130 + i / 5, 25)));
    expect(steady(passing)).toBeLessThan(0.15);
  });
});
