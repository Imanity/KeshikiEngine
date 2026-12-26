import { expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { decodeSigned, NEAREST_ZOOM } from './ground-levels.ts';
import { toPixel } from './mercator.ts';
import {
  addColors,
  compareSeason,
  emptySample,
  MOST_CHANGE,
  SEASON_LEVEL,
  type SeasonSample,
  SEASON_SIZE as SIZE,
  seasonWindows,
} from './season-colors.ts';

type Color = [r: number, g: number, b: number];
const CELLS = SIZE ** 2;
const middle = (SIZE / 2) * SIZE + SIZE / 2;
const GREEN: Color = [31, 53, 22];
const BROWN: Color = [50, 49, 32];

/** 按格子给出颜色，null 为没看清 */
function sampleOf(colorAt: (column: number, row: number) => Color | null, days = 0): SeasonSample {
  const sample = emptySample(days);
  for (let i = 0; i < CELLS; i++) {
    const color = colorAt(i % SIZE, Math.floor(i / SIZE));
    if (color) sample.pixels.set([...color, 255], 4 * i);
  }
  return sample;
}
const flat = (color: Color, days = 0) => sampleOf(() => color, days);
const reference = flat(GREEN).pixels;

/** 某一格改色后的结果 */
function changedAt(samples: SeasonSample[], from: Uint8Array = reference, cell = middle) {
  const compared = compareSeason(samples, from);
  if (!compared) throw new Error('应当可以比较');
  return [0, 1, 2].map(
    (c) => from[4 * cell + c] * Math.exp(MOST_CHANGE * decodeSigned(compared.pixels[4 * cell + c])),
  );
}
/** 极暗处的比值有意压低，因此容许少许出入 */
function expectColor(actual: number[], expected: Color, tolerance = 2) {
  actual.forEach((value, c) => {
    expect(Math.abs(value - expected[c])).toBeLessThan(tolerance);
  });
}

it('每格恰好合地形的几格，机位在正中', () => {
  const [latitude, longitude] = [36 * RAD, 138 * RAD];
  const windows = seasonWindows(latitude, longitude);
  windows.forEach(({ zoom, left, top, size }, i) => {
    expect(2 ** (NEAREST_ZOOM - SEASON_LEVEL - i - zoom)).toBe(4);
    const [x, y] = toPixel(latitude, longitude, zoom);
    expect(Math.abs(x - left - size / 2)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(y - top - size / 2)).toBeLessThanOrEqual(0.5);
  });
});

it('与现有影像相同时丝毫不改', () => {
  const compared = compareSeason([flat(GREEN)], reference);
  for (let i = 0; i < CELLS; i++)
    expect([...(compared?.pixels.subarray(4 * i, 4 * i + 3) ?? [])]).toEqual([128, 128, 128]);
});

it('换成当季的颜色', () => {
  expectColor(changedAt([flat(BROWN)]), BROWN);
});

it('变化超出能编码的范围时取边界', () => {
  const [r] = changedAt([flat([250, 53, 22])]);
  expect(r / GREEN[0]).toBeCloseTo(4, 1);
});

it('没看清的地方由四周补上', () => {
  const holed = sampleOf((x, y) => (Math.hypot(x - SIZE / 2, y - SIZE / 2) < 10 ? null : BROWN));
  expectColor(changedAt([holed]), BROWN);
});

it('现有影像缺失的地方不参与比较', () => {
  const partial = reference.slice();
  // 没有影像处为黑色，若计入会使四周的比值偏高
  for (let i = 0; i < CELLS; i++) if (i % SIZE > SIZE / 2 + 2) partial.fill(0, 4 * i, 4 * i + 4);
  expectColor(changedAt([flat(BROWN)], partial), BROWN);
});

it('明暗以约 1 km 的平均为准，不把坡面的向背再算一遍', () => {
  const striped = sampleOf((x) => (x % 2 ? [25, 25, 16] : [100, 98, 64]));
  const [, left] = changedAt([striped]);
  const [, right] = changedAt([striped], reference, middle + 1);
  // 原本相差 73；9 格宽的平均中，明暗两种只差一条
  expect(Math.abs(left - right)).toBeLessThan(10);
});

it('薄云偏蓝偏亮，分量很小；离日期远的分量也小', () => {
  const hazy: Color = [90, 95, 80];
  expectColor(changedAt([flat(hazy), flat(BROWN)]), BROWN);
  const compared = compareSeason([flat(BROWN, 0), flat(BROWN, 12)], reference);
  expect(compared?.shares[0]).toBeCloseTo(1 / (1 + Math.exp(-2)), 3);
});

it('外缘过渡到全图的平均，图外可以沿用', () => {
  const half = sampleOf((x) => (x < SIZE / 2 ? BROWN : GREEN));
  const compared = compareSeason([half], reference);
  const row = SIZE / 2;
  const redAt = (column: number) => compared?.pixels[4 * (row * SIZE + column)];
  expect(redAt(0)).toBe(redAt(SIZE - 1));
  expect(redAt(SIZE / 4)).toBeGreaterThan(redAt((3 * SIZE) / 4) ?? 255);
});

it('没有一格可比时为 null', () => {
  expect(compareSeason([emptySample(0)], reference)).toBeNull();
  expect(compareSeason([flat(BROWN)], new Uint8Array(4 * CELLS))).toBeNull();
});

const [PLANTS, CLOUD, WATER, SNOW] = [4, 9, 6, 11];
/** 窗口中每格对应影像的一个像素，四周各多一圈 */
function photograph(kindAt: (column: number, row: number) => number) {
  const window = { zoom: 9, left: 1000, top: 1000, size: 8 };
  const size = window.size + 2;
  const raster = { westM: 0, northM: 0, spacingM: 1, width: size, height: size };
  const kinds = Uint8Array.from({ length: size ** 2 }, (_, i) =>
    kindAt((i % size) - 1, Math.floor(i / size) - 1),
  );
  const colors = Uint8Array.from({ length: 3 * size ** 2 }, (_, i) => BROWN[i % 3]);
  let cell = 0;
  const wanted = new Uint8Array(window.size ** 2).fill(1);
  const sample = { pixels: new Uint8Array(4 * window.size ** 2), days: 0 };
  // 逐格调用，按次序给出对应像素的中心
  const project = (): [number, number] => {
    const [column, row] = [cell % window.size, Math.floor(cell / window.size)];
    cell++;
    return [column + 1.5, -(row + 1.5)];
  };
  const images = {
    colors: { ...raster, pixels: colors },
    kinds: { ...raster, pixels: kinds },
  };
  addColors(sample, window, wanted, images, project);
  return (column: number, row: number) => sample.pixels[4 * (row * window.size + column) + 3] > 0;
}

it('只取植被与裸地的颜色，紧邻云的也不要', () => {
  const isSeen = photograph((x, y) => {
    if (x === 2 && y === 2) return CLOUD;
    if (x === 6 && y === 1) return WATER;
    return x === 6 && y === 5 ? SNOW : PLANTS;
  });
  expect(isSeen(6, 1)).toBe(false);
  expect(isSeen(6, 5)).toBe(false);
  expect(isSeen(6, 2)).toBe(true);
  for (const [x, y] of [
    [2, 2],
    [1, 1],
    [3, 3],
    [2, 3],
  ])
    expect(isSeen(x, y)).toBe(false);
  expect(isSeen(4, 2)).toBe(true);
});
