import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../math/vec3.ts';
import { metersPerPixel, toMercator, worldSize } from '../terrain/mercator.ts';
import { addPost, lampsOnDeck } from './lamp-posts.ts';
import type { MapLine, RoadLine } from './road-line.ts';
import { roadWindow } from './road-map.ts';
import {
  drawLampLight,
  LIGHT_STRIDE,
  lampLux,
  lampsAlong,
  MOST_STREET_LUX,
  packLights,
  roadDensity,
} from './street-lamps.ts';

const SITE = { latitude: 0.62, longitude: 2.44 };
const PER_M = 1 / (metersPerPixel(SITE.latitude, 0) * worldSize(0));
const [homeX, homeY] = toMercator(SITE.latitude, SITE.longitude);
/** 相对机位以东、以北若干米 */
const at = (x: number, y: number): MapLine[number] => [homeX + x * PER_M, homeY - y * PER_M];

const road = (points: MapLine, options: Partial<RoadLine> = {}): RoadLine => ({
  points,
  halfWidthM: 2.75,
  surface: 'plain',
  onFoot: false,
  deckLayer: 0,
  ...options,
});
/** 每隔 everyM 一条的方格路网，向四面各延伸 reachM */
const grid = (everyM: number, reachM = 1_000, options: Partial<RoadLine> = {}) => {
  const count = Math.floor(reachM / everyM);
  return Array.from({ length: 2 * count + 1 }, (_, i) => (i - count) * everyM).flatMap((d) => [
    road([at(-reachM, d), at(reachM, d)], options),
    road([at(d, -reachM), at(d, reachM)], options),
  ]);
};
const within = (reachM: number) => (lamp: { x: number; y: number }) =>
  Math.max(Math.abs(lamp.x), Math.abs(lamp.y)) < reachM;

describe('沿路推算的灯', () => {
  it('路网越密，亮灯的路越多；山间的一条路没有灯', () => {
    // 间隔 100 m 的方格合每平方公里 20 km
    const lines = grid(100);
    expect(roadDensity(lines, SITE.latitude)(at(0, 0))).toBeCloseTo(20, -1);
    const lamps = lampsAlong(lines, SITE).filter(within(500));
    // 1 km² 中约 20 km 的路，每 35 m 一盏
    expect(lamps.length).toBeGreaterThan(480);
    expect(lamps.length).toBeLessThan(680);
    const village = lampsAlong(grid(250), SITE).filter(within(500));
    expect(village.length).toBeLessThan(0.3 * lamps.length);
    expect(lampsAlong([road([at(-900, 0), at(900, 0)])], SITE)).toEqual([]);
  });

  it('立在路边，灯头伸到路缘以内或上方；步道、铁路与土路旁没有', () => {
    const lines = grid(100, 1_000, { surface: 'twoWay', halfWidthM: 4 });
    const lamps = lampsAlong(lines, SITE);
    expect(lamps.length).toBeGreaterThan(100);
    const asides = (place: number[]) =>
      place.map((value) => Math.abs(value - 100 * Math.round(value / 100)));
    const asideOf = (place: number[]) => Math.min(...asides(place));
    // 路口附近分不清属于哪条路
    const isMidway = ({ pole }: { pole: number[] }) => Math.max(...asides(pole)) > 12;
    // 瓦片的地图按球面计，离机位越远，与椭球上的位置差得越多
    for (const { x, y, pole, heightM, z } of lamps.filter(within(180)).filter(isMidway)) {
      expect(Math.abs(asideOf(pole) - 4.6)).toBeLessThan(0.6);
      expect(Math.abs(asideOf([x, y]) - 2.6)).toBeLessThan(0.6);
      expect([heightM, z]).toEqual([10, 10]);
    }
    for (const options of [
      { onFoot: true, surface: 'walkway' },
      { surface: 'ballast' },
      { surface: 'unpaved' },
    ] as const)
      expect(lampsAlong([...lines, ...grid(90, 900, options)], SITE).length).toBe(lamps.length);
  });

  it('走开几步再算，灯仍在原处', () => {
    const lines = grid(120, 1_500);
    const [east, north] = [180, -240];
    const moved = {
      latitude: SITE.latitude + north / 6.36e6,
      longitude: SITE.longitude + east / (6.38e6 * Math.cos(SITE.latitude)),
    };
    const [before, after] = [SITE, moved].map((site) => lampsAlong(lines, site));
    expect(after.length).toBe(before.length);
    before.forEach(({ x, y, tone }, i) => {
      expect(Math.hypot(after[i].x + east - x, after[i].y + north - y)).toBeLessThan(3);
      expect(after[i].tone).toBe(tone);
    });
  });

  it('按 LIGHT_STRIDE 依次排列', () => {
    const packed = packLights([
      { x: 1, y: 2, z: 3, candela: 4, tone: 0.5 },
      { x: 6, y: 7, z: 8, candela: 9, tone: 1 },
    ]);
    expect(packed.length).toBe(2 * LIGHT_STRIDE);
    expect([...packed]).toEqual([1, 2, 3, 4, 0.5, 6, 7, 8, 9, 1]);
  });
});

describe('路灯的照度', () => {
  const averageOn = (options: Partial<RoadLine>, halfWidthM: number) => {
    const lines = grid(100, 1_000, { ...options, halfWidthM });
    const lamps = lampsAlong(lines, SITE);
    const window = roadWindow(SITE.latitude, SITE.longitude, 16);
    const light = drawLampLight(window, lamps, SITE.latitude);
    const spacingM = metersPerPixel(SITE.latitude, 16);
    const { size, left, top } = window;
    let [sum, count] = [0, 0];
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const x = (left + i + 0.5 - homeX * worldSize(16)) * spacingM;
        const y = (homeY * worldSize(16) - top - j - 0.5) * spacingM;
        if (Math.max(Math.abs(x), Math.abs(y)) > 400) continue;
        // 避开路口，只看一条条路的中段
        if (Math.abs(y - 100 * Math.round(y / 100)) > halfWidthM) continue;
        if (Math.abs(x - 100 * Math.round(x / 100)) < 20) continue;
        sum += (light[j * size + i] / 255) ** 2 * MOST_STREET_LUX;
        count++;
      }
    return sum / count;
  };

  it('干道的路面约 15 lx，小街 3–5 lx；CIE 115 与日本防犯設備協会', () => {
    const main = averageOn({ surface: 'twoWay' }, 4.5);
    expect(main).toBeGreaterThan(11);
    expect(main).toBeLessThan(22);
    const minor = averageOn({}, 2.75);
    expect(minor).toBeGreaterThan(2.5);
    expect(minor).toBeLessThan(6);
  });

  it('正下方按距离的平方，几倍灯高以外照不到', () => {
    expect(lampLux(2000, 10, 0)).toBeCloseTo(20);
    expect(lampLux(2000, 10, 10)).toBeCloseTo(10);
    expect(lampLux(2000, 10, 41)).toBe(0);
  });
});

describe('灯杆', () => {
  it('由杆脚到灯头，横臂伸向灯', () => {
    const corners: Vec3[] = [];
    const lamp = { x: 12, y: 50, z: 30, heightM: 10, candela: 1, tone: 0 };
    addPost((a, b, c) => corners.push(a, b, c), { ...lamp, pole: [10, 50] });
    const [xs, , zs] = [0, 1, 2].map((axis) => corners.map((corner) => corner[axis]));
    expect(Math.min(...zs)).toBeCloseTo(19.5);
    expect(Math.max(...zs)).toBeCloseTo(30, 0);
    expect(Math.min(...xs)).toBeGreaterThan(9.8);
    expect(Math.max(...xs)).toBeCloseTo(12.25);
  });

  it('桥面两侧交错，随桥面升高', () => {
    const deck = [0, 1, 2, 3].map((i) => ({ x: 0, y: 70 * i, z: 7 * i, ground: 0 }));
    const lamps = lampsOnDeck(deck, 5);
    expect(lamps).toHaveLength(6);
    expect(lamps.map(({ x }) => Math.sign(x))).toEqual([1, -1, 1, -1, 1, -1]);
    for (const { y, z } of lamps) expect(z).toBeCloseTo(y / 10 + 10);
  });
});
