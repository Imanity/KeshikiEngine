import { type MapWindow, metersPerPixel, toPixel, windowAxes } from './mercator.ts';
import { NEAREST_M, type Skyline, type Viewpoint, visitGround } from './skyline.ts';

/** 某处地面最近一次看清时的状态 */
export const UNSEEN = 0;
export const BARE = 1;
export const SNOW = 2;
/** 找过影像，但一直被云或阴影挡住；不必再找 */
export const HIDDEN = 3;

export const isSeen = (state: number) => state === BARE || state === SNOW;

export interface SnowStates {
  /** 各格的状态，逐行排列 */
  ground: Uint8Array;
  /** 各格看清的日期，1970 年起的天数；没有看清的为 0 */
  seenOn: Uint16Array;
}

/** 一幅由多日影像拼成的积雪图 */
export interface SnowSurvey extends MapWindow, SnowStates {
  /** 最早与最晚的拍摄日期，UTC 毫秒 */
  fromMs: number;
  toMs: number;
}

/** 卫星影像的一部分，UTM 投影，上北右东 */
export interface Raster {
  /** 左上角的坐标 */
  westM: number;
  northM: number;
  spacingM: number;
  width: number;
  height: number;
  /** 逐行排列，三波段的影像每像素依次为红、绿、蓝 */
  pixels: Uint8Array;
}

/**
 * Sentinel-2 的地物类别（SCL）中能判断有无积雪的几类：植被、裸地、水面与积雪。
 * 其余是云、云影、山影、饱和与未分类，不采用。
 */
const GROUND_OF_CLASS = Uint8Array.from({ length: 256 }, (_, c) =>
  c === 11 ? SNOW : c >= 4 && c <= 6 ? BARE : UNSEEN,
);

/** 用 day 那天的一景影像填补还没有看清的格子。wanted 为 0 的格子不需要。 */
export function addScene(
  survey: SnowSurvey,
  wanted: Uint8Array,
  { westM, northM, spacingM, width, height, pixels: classes }: Raster,
  project: (latitude: number, longitude: number) => [eastM: number, northM: number],
  day: number,
) {
  const { size, ground, seenOn } = survey;
  const { latitudes, longitudes } = windowAxes(survey);
  let seen = 0;
  for (let i = 0; i < ground.length; i++) {
    if (!wanted[i] || ground[i] !== UNSEEN) continue;
    const [east, north] = project(latitudes[Math.floor(i / size)], longitudes[i % size]);
    const x = Math.floor((east - westM) / spacingM);
    const y = Math.floor((northM - north) / spacingM);
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    ground[i] = GROUND_OF_CLASS[classes[y * width + x]];
    if (ground[i] === UNSEEN) continue;
    seenOn[i] = day;
    seen++;
  }
  return seen;
}

/** 机位看得见的地面在图中占据的格子，连同插值所需的相邻格；beyondM 以内的不算 */
export function visibleCells(
  window: MapWindow,
  skyline: Skyline,
  viewpoint: Pick<Viewpoint, 'latitude' | 'longitude'>,
  beyondM: number,
) {
  const { size } = window;
  const cells = new Uint8Array(size * size);
  const locate = locator(window);
  visitGround(skyline, viewpoint, (_, distanceM, latitude, longitude) => {
    if (distanceM < beyondM) return;
    const [x, y] = locate(latitude, longitude).map(Math.floor);
    if (x < 0 || y < 0 || x >= size - 1 || y >= size - 1) return;
    for (const i of [y * size + x, (y + 1) * size + x]) cells.fill(1, i, i + 2);
  });
  // 浮雕由 NEAREST_M 起才有记录，由此到脚下都看得见
  if (beyondM < NEAREST_M) {
    const { latitude, longitude } = viewpoint;
    const [x, y] = locate(latitude, longitude);
    const reach = NEAREST_M / metersPerPixel(latitude, window.zoom);
    const [from, to] = [Math.floor(x - reach), Math.ceil(x + reach)];
    for (let row = Math.floor(y - reach); row <= y + reach + 1; row++)
      cells.fill(1, row * size + from, row * size + to + 1);
  }
  return cells;
}

/** 经纬度 → 图中的位置，整数处为格子中心 */
export function locator({ zoom, left, top }: MapWindow) {
  return (latitude: number, longitude: number): [x: number, y: number] => {
    const [x, y] = toPixel(latitude, longitude, zoom);
    return [x - left - 0.5, y - top - 0.5];
  };
}

/** 把积雪图对应到地形的各格。两者通常重合；使用附近机位留存的积雪图时会错开。 */
export function alignSurvey(survey: SnowSurvey, window: MapWindow): SnowStates {
  const scale = 2 ** (survey.zoom - window.zoom);
  const { size } = window;
  const index = (origin: number, surveyOrigin: number) =>
    Array.from({ length: size }, (_, i) => Math.floor((origin + i + 0.5) * scale - surveyOrigin));
  const [columns, rows] = [index(window.left, survey.left), index(window.top, survey.top)];
  const [ground, seenOn] = [new Uint8Array(size * size), new Uint16Array(size * size)];
  rows.forEach((y, row) => {
    if (y < 0 || y >= survey.size) return;
    columns.forEach((x, column) => {
      if (x < 0 || x >= survey.size) return;
      ground[row * size + column] = survey.ground[y * survey.size + x];
      seenOn[row * size + column] = survey.seenOn[y * survey.size + x];
    });
  });
  return { ground, seenOn };
}

/**
 * 把各幅图中的积雪铺到浮雕上，每像素为被雪覆盖的比例，0–255。
 * 图由近到远排列，取第一幅含有该点的；都不含时按没有雪处理。
 */
export function drapeSnow(
  skyline: Skyline,
  viewpoint: Pick<Viewpoint, 'latitude' | 'longitude'>,
  maps: { window: MapWindow; cover: Uint8Array }[],
) {
  const draped = new Uint8Array(skyline.relief.length);
  const samplers = maps.map(({ window, cover }) => {
    const locate = locator(window);
    const { size } = window;
    return (latitude: number, longitude: number) => {
      const [x, y] = locate(latitude, longitude);
      const [x0, y0] = [Math.floor(x), Math.floor(y)];
      if (x0 < 0 || y0 < 0 || x0 >= size - 1 || y0 >= size - 1) return null;
      const [fx, fy, i] = [x - x0, y - y0, y0 * size + x0];
      return (
        (1 - fy) * ((1 - fx) * cover[i] + fx * cover[i + 1]) +
        fy * ((1 - fx) * cover[i + size] + fx * cover[i + size + 1])
      );
    };
  });
  visitGround(skyline, viewpoint, (index, _, latitude, longitude) => {
    for (const sample of samplers) {
      const value = sample(latitude, longitude);
      if (value === null) continue;
      draped[index] = Math.round(value);
      return;
    }
  });
  return draped;
}
