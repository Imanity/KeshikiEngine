import { expect, it } from 'vitest';
import { metersPerPixel, toMercator, worldSize } from '../terrain/mercator.ts';
import { type RoadLine, SURFACE } from './road-line.ts';
import { drawRoads, KIND_SHIFT, ROAD_REACH_M, ROAD_ZOOMS, WIDTH_STEPS_PER_M } from './road-map.ts';

const LATITUDE = 0.6;
const [ZOOM] = ROAD_ZOOMS;
const SIZE = 64;
const [cx, cy] = toMercator(LATITUDE, 2).map((value) => Math.round(value * worldSize(ZOOM)));
const WINDOW = { zoom: ZOOM, left: cx - SIZE / 2, top: cy - SIZE / 2, size: SIZE };
const SPACING_M = metersPerPixel(LATITUDE, ZOOM);

/** 窗口中的一条路，端点以格计 */
const road = (points: [number, number][], options: Partial<RoadLine> = {}): RoadLine => ({
  points: points.map(([x, y]) => [
    (WINDOW.left + x) / worldSize(ZOOM),
    (WINDOW.top + y) / worldSize(ZOOM),
  ]),
  halfWidthM: 3,
  surface: 'plain',
  onFoot: false,
  deckLayer: 0,
  ...options,
});

const draw = (...lines: RoadLine[]) => {
  const { distances, remainders, kinds } = drawRoads(WINDOW, lines, LATITUDE);
  return {
    /** 离中心线多远，两侧一正一负，米 */
    offsetAt: (x: number, y: number) => {
      const at = y * SIZE + x;
      return ((distances[at] + remainders[at] / 256 - 128) / 127) * ROAD_REACH_M;
    },
    kindAt: (x: number, y: number) => kinds[y * SIZE + x] >> KIND_SHIFT,
    halfWidthAt: (x: number, y: number) =>
      (kinds[y * SIZE + x] & ((1 << KIND_SHIFT) - 1)) / WIDTH_STEPS_PER_M,
  };
};

it('记下离中心线的距离，两侧一正一负，远处没有路', () => {
  const map = draw(
    road([
      [4, 32],
      [60, 32],
    ]),
  );
  // 格的中心在 .5 处
  expect(Math.abs(map.offsetAt(30, 34))).toBeCloseTo(2.5 * SPACING_M, 2);
  expect(map.offsetAt(30, 34)).toBeCloseTo(-map.offsetAt(30, 29), 2);
  expect(map.kindAt(30, 32)).toBe(SURFACE.plain);
  expect(map.halfWidthAt(30, 32)).toBe(3);
  expect(map.kindAt(30, 50)).toBe(SURFACE.none);
});

it('画的方向不影响正负，首尾相接的几段才连得上', () => {
  const forward = draw(
    road([
      [4, 32],
      [60, 36],
    ]),
  );
  const backward = draw(
    road([
      [60, 36],
      [4, 32],
    ]),
  );
  for (const x of [10, 30, 50])
    expect(backward.offsetAt(x, 36)).toBeCloseTo(forward.offsetAt(x, 36), 2);
});

it('宽窄两条路相交，路口属于离路缘更深的一条', () => {
  const map = draw(
    road(
      [
        [32, 4],
        [32, 60],
      ],
      { halfWidthM: 1.25, surface: 'walkway' },
    ),
    road(
      [
        [4, 32],
        [60, 32],
      ],
      { halfWidthM: 5, surface: 'twoWay' },
    ),
  );
  expect(map.kindAt(32, 32)).toBe(SURFACE.twoWay);
  expect(map.kindAt(32, 50)).toBe(SURFACE.walkway);
});
