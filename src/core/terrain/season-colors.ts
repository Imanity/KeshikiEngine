import { smoothstep } from '../math/smoothstep.ts';
import type { Vec3 } from '../math/vec3.ts';
import { LEVEL_SIZE, NEAREST_ZOOM, SKY_SIZE } from './ground-levels.ts';
import { type MapWindow, toPixel, windowAxes } from './mercator.ts';
import type { Raster } from './snow-survey.ts';

/** 每幅的边长，格；与天空矢量相同，放在同一个纹理里 */
export const SEASON_SIZE = SKY_SIZE;
/** 一格的宽度合地形的几格 */
export const SEASON_CELL = LEVEL_SIZE / SEASON_SIZE;
/** 第一幅对应地形的这一级：每格在中纬度约 120 m，与影像的 160 m 相当。其后每幅粗一倍 */
export const SEASON_LEVEL = 1;
/** 两幅各覆盖约 18 与 36 km；更远处取平均，那里已几乎融入空气透视 */
export const SEASON_MAPS = 2;

/** 以某点为中心的各幅窗口，由近到远 */
export const seasonWindows = (latitude: number, longitude: number): MapWindow[] =>
  Array.from({ length: SEASON_MAPS }, (_, i) => {
    const zoom = NEAREST_ZOOM - SEASON_LEVEL - i - Math.log2(SEASON_CELL);
    const [left, top] = toPixel(latitude, longitude, zoom).map(
      (center) => Math.round(center) - SEASON_SIZE / 2,
    );
    return { zoom, left, top, size: SEASON_SIZE };
  });

/** 某一天的颜色，已对应到窗口的各格 */
export interface SeasonSample {
  /** 每格依次为红、绿、蓝与是否看清 */
  pixels: Uint8Array;
  /** 离所求的日期多少天 */
  days: number;
}

export const emptySample = (days: number): SeasonSample => ({
  pixels: new Uint8Array(4 * SEASON_SIZE ** 2),
  days,
});

/** 地物类别（SCL）中可以取颜色的两类：植被与裸地。水面、积雪与山影都不算 */
const isLand = (kind: number) => kind === 4 || kind === 5;
/** 云影、云与薄云 */
const isCloudy = (kind: number) => kind === 3 || (kind >= 8 && kind <= 10);

/** 投影坐标在影像中是第几个像素；不在其中或在最外一圈时为 −1 */
function pixelAt(image: Raster, [eastM, upM]: [eastM: number, northM: number]) {
  const x = Math.floor((eastM - image.westM) / image.spacingM);
  const y = Math.floor((image.northM - upM) / image.spacingM);
  const isInside = x >= 1 && y >= 1 && x < image.width - 1 && y < image.height - 1;
  return isInside ? y * image.width + x : -1;
}

/** 云的边缘分类不准，紧邻云的也不要 */
function isClear({ pixels, width }: Raster, at: number) {
  for (const row of [at - width, at, at + width])
    for (let i = row - 1; i <= row + 1; i++) if (isCloudy(pixels[i])) return false;
  return isLand(pixels[at]);
}

/** places 中有多少处看得清地面 */
export const countClear = (kinds: Raster, places: [eastM: number, northM: number][]) =>
  places.filter((place) => {
    const at = pixelAt(kinds, place);
    return at >= 0 && isClear(kinds, at);
  }).length;

/** 用同一天的一景影像填补还没有颜色的格子；kinds 为地物类别，wanted 为 0 的格子不需要 */
export function addColors(
  { pixels }: SeasonSample,
  window: MapWindow,
  wanted: Uint8Array,
  { colors, kinds }: { colors: Raster; kinds: Raster },
  project: (latitude: number, longitude: number) => [eastM: number, northM: number],
) {
  const { size } = window;
  const { latitudes, longitudes } = windowAxes(window);
  for (let i = 0; i < wanted.length; i++) {
    if (!wanted[i] || pixels[4 * i + 3]) continue;
    const place = project(latitudes[Math.floor(i / size)], longitudes[i % size]);
    const [color, kind] = [pixelAt(colors, place), pixelAt(kinds, place)];
    if (color < 0 || kind < 0 || !isClear(kinds, kind)) continue;
    pixels.set(colors.pixels.subarray(3 * color, 3 * color + 3), 4 * i);
    pixels[4 * i + 3] = 255;
  }
}

/** 日期每远这么多天，分量减为 1/e */
const FADE_DAYS = 6;
/** 蓝色比各天中最低的每高出这么多，分量减为 1/e：薄云常被当作地面，颜色偏蓝、偏亮 */
const HAZE = 6;

/** 各天的颜色合为一幅，第四项为有无；shares 为各天所占的比例 */
function blend(samples: SeasonSample[]) {
  const nearest = Math.min(...samples.map(({ days }) => days));
  const colors = new Float32Array(samples[0].pixels.length);
  const totals = samples.map(() => 0);
  let known = 0;
  for (let i = 0; i < colors.length; i += 4) {
    const seen = samples.filter(({ pixels }) => pixels[i + 3]);
    if (seen.length === 0) continue;
    const clearest = Math.min(...seen.map(({ pixels }) => pixels[i + 2]));
    const weights = samples.map(({ pixels, days }) =>
      pixels[i + 3]
        ? Math.exp((nearest - days) / FADE_DAYS - (pixels[i + 2] - clearest) / HAZE)
        : 0,
    );
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    samples.forEach(({ pixels }, day) => {
      const weight = weights[day] / total;
      totals[day] += weight;
      for (let c = 0; c < 3; c++) colors[i + c] += weight * pixels[i + c];
    });
    colors[i + 3] = 1;
    known++;
  }
  return { colors, shares: totals.map((total) => total / Math.max(1, known)) };
}

/** 每格四周 radius 格以内的合计除以格数，channels 项一组；图外按 0 计 */
function boxBlur(values: Float32Array, size: number, channels: number, radius: number) {
  let from = values;
  for (const [step, line] of [
    [channels, size * channels],
    [size * channels, channels],
  ]) {
    const to = new Float32Array(from.length);
    for (let row = 0; row < size; row++)
      for (let c = 0; c < channels; c++) {
        const start = row * line + c;
        let sum = 0;
        for (let i = 0; i < radius; i++) sum += from[start + i * step];
        for (let i = 0; i < size; i++) {
          if (i + radius < size) sum += from[start + (i + radius) * step];
          if (i > radius) sum -= from[start + (i - radius - 1) * step];
          to[start + i * step] = sum / (2 * radius + 1);
        }
      }
    from = to;
  }
  return from;
}

/** 由远及近，以四周多大范围的平均为准，格；没看清的地方由远处补上 */
const RADII = [64, 16, 4, 1];
/** 最近的一圈只取颜色，明暗仍以四周约 1 km 的为准：坡面的向背由渲染时计算，不能再算一遍 */
const HUE_ONLY = 1;
/** 避免极暗处的比值失去意义，显示值 */
const FLOOR = 3;
/** 编码的范围：最多为原来的 4 倍或 1/4 */
export const MOST_CHANGE = Math.log(4);
/** 离中心这么远起过渡到全图的平均，以半个边长为 1；着色器只用到 0.87 以内，图外沿用边上的 */
const FADING = [0.88, 0.98] as const;

const lumaOf = ([r, g, b]: ArrayLike<number> & Iterable<number>) =>
  0.2126 * r + 0.7152 * g + 0.0722 * b;

/** 绿色比红、蓝多出多少，以亮度为 1；树林约 0.5，砂石与冰雪约 0。与 shaders/season.glsl 一致 */
const greenness = ([r, g, b]: Float32Array) =>
  (g - 0.5 * (r + b)) / Math.max(1e-3, lumaOf([r, g, b]));

/** 当季与现有影像中颜色的合计 → 两者之比的对数 */
const changeOf = (sums: ArrayLike<number>, at: number, known: number) =>
  [0, 1, 2].map((c) =>
    Math.log((sums[at + c] / known + FLOOR) / (sums[at + 3 + c] / known + FLOOR)),
  ) as Vec3;

/**
 * 当季的颜色与现有影像之比。reference 为现有影像在各格中的颜色，第四项为有无。
 * 结果每格依次为红、绿、蓝之比的对数，128 为不变，与现有影像在四周有多绿；没有一格可比时为 null。
 */
export function compareSeason(samples: SeasonSample[], reference: Uint8Array) {
  const { colors, shares } = blend(samples);
  const cells = SEASON_SIZE ** 2;
  // 两边只取同一批格子，才可以相比
  const pairs = new Float32Array(7 * cells);
  const all = new Array<number>(7).fill(0);
  for (let i = 0; i < cells; i++) {
    if (!colors[4 * i + 3] || !reference[4 * i + 3]) continue;
    for (let c = 0; c < 3; c++) {
      pairs[7 * i + c] = colors[4 * i + c];
      pairs[7 * i + 3 + c] = reference[4 * i + c];
    }
    pairs[7 * i + 6] = 1;
    for (let c = 0; c < 7; c++) all[c] += pairs[7 * i + c];
  }
  if (all[6] === 0) return null;

  const average = changeOf(all, 0, all[6]);
  const change = Float32Array.from({ length: 3 * cells }, (_, i) => average[i % 3]);
  for (const radius of RADII) {
    const sums = boxBlur(pairs, SEASON_SIZE, 7, radius);
    for (let i = 0; i < cells; i++) {
      const known = sums[7 * i + 6];
      if (known < 1e-4) continue;
      const former = change.subarray(3 * i, 3 * i + 3);
      const here = changeOf(sums, 7 * i, known);
      const shift = radius === HUE_ONLY ? lumaOf(former) - lumaOf(here) : 0;
      const trust = Math.min(1, 4 * known);
      for (let c = 0; c < 3; c++) former[c] += trust * (here[c] + shift - former[c]);
    }
  }
  return { pixels: encode(change, average, reference), shares };
}

function encode(change: Float32Array, average: Vec3, reference: Uint8Array) {
  const cells = SEASON_SIZE ** 2;
  const around = boxBlur(Float32Array.from(reference), SEASON_SIZE, 4, 1);
  const signed = (value: number) => 128 + Math.round(127 * Math.max(-1, Math.min(1, value)));
  const outward = (position: number) => Math.abs((2 * position + 1) / SEASON_SIZE - 1);
  const pixels = new Uint8Array(4 * cells);
  for (let i = 0; i < cells; i++) {
    const [column, row] = [i % SEASON_SIZE, Math.floor(i / SEASON_SIZE)];
    const fading = smoothstep(...FADING, Math.max(outward(column), outward(row)));
    for (let c = 0; c < 3; c++) {
      const value = change[3 * i + c] + fading * (average[c] - change[3 * i + c]);
      pixels[4 * i + c] = signed(value / MOST_CHANGE);
    }
    pixels[4 * i + 3] = signed(greenness(around.subarray(4 * i, 4 * i + 3)));
  }
  return pixels;
}
