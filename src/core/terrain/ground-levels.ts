import type { Outcrop } from '../buildings/outcrops.ts';
import { fromHalf, toHalf } from '../math/half-float.ts';
import type { Vec3 } from '../math/vec3.ts';
import type { ElevationGrid } from './elevation-grid.ts';
import type { SurveyedPatch } from './foreground.ts';
import { type MapWindow, metersPerPixel, toPixel, windowAxes, worldSize } from './mercator.ts';

/** 12 级是全球覆盖的最高一级，约 30 m 数据 */
export const NEAREST_ZOOM = 12;
export const FARTHEST_ZOOM = 6;
/** 地形的级数 */
export const LEVELS = NEAREST_ZOOM - FARTHEST_ZOOM + 1;
/** 每一级的边长，像素：比两块瓦片略宽，墨卡托比例随纬度变化时仍能覆盖 */
export const LEVEL_SIZE = 1152;
/** 天空矢量变化平缓，每四个像素取一个 */
export const SKY_SIZE = LEVEL_SIZE / 4;
/** 离机位多少个像素以内用这一级，更远的用下一级 */
export const LEVEL_REACH = 500;

/** 一级地形：以机位为中心的正方形，与高程瓦片逐像素对应 */
export interface GroundLevel extends MapWindow {
  spacingM: number;
  /** 载入时机位地面的海拔，米；各处的高度以此为零点 */
  groundElevationM: number;
  /** 海拔与机位地面之差，米，半精度浮点。相对误差固定，因此从机位看去的角度误差处处极小 */
  heights: Uint16Array;
  /** 最高处与机位地面的高差，米 */
  highestM: number;
  /** 走得到的礁石，只有最近的一级有；地形中没有它们 */
  outcrops?: Outcrop[];
  /** 以实测高程铺过的几块，也只有最近的一级有 */
  patches?: SurveyedPatch[];
  /** 法线的东、北分量，−1..1 → 0..255 */
  normals: Uint8Array;
  /** 天空矢量的东、北、上分量，−1..1 → 0..255，第四通道不用；见 skyVector */
  sky: Uint8Array;
}

/** 只有高低，不含供绘制的法线与天光 */
export type LevelHeights = Omit<GroundLevel, 'normals' | 'sky'>;

/** 一级高程，未编码 */
export interface ElevationWindow extends MapWindow, Pick<GroundLevel, 'outcrops' | 'patches'> {
  spacingM: number;
  elevations: Float32Array;
}

/**
 * 站在此处时，各级地形是否仍够用。levelAt（shaders/terrain.glsl）按离眼睛的远近选用各级，
 * 走得太远，某些方向上会超出窗口。
 */
export function isWithin(
  [{ zoom, left, top, size }]: MapWindow[],
  { latitude, longitude }: { latitude: number; longitude: number },
) {
  const [x, y] = toPixel(latitude, longitude, zoom);
  const strayed = Math.max(Math.abs(x - left - size / 2), Math.abs(y - top - size / 2));
  return strayed < size / 2 - LEVEL_REACH;
}

/** 某一级以机位为中心的窗口 */
export function levelWindow(latitude: number, longitude: number, zoom: number): MapWindow {
  const [left, top] = toPixel(latitude, longitude, zoom).map(
    (center) => Math.round(center) - LEVEL_SIZE / 2,
  );
  return { zoom, left, top, size: LEVEL_SIZE };
}

/** 取出以机位为中心的一块高程；缺少瓦片处为 NaN。 */
export function cutWindow(
  grid: ElevationGrid,
  zoom: number,
  latitude: number,
  longitude: number,
): ElevationWindow {
  const window = levelWindow(latitude, longitude, zoom);
  return {
    ...window,
    spacingM: metersPerPixel(latitude, zoom),
    elevations: grid.cut(window.left, window.top, LEVEL_SIZE),
  };
}

/** 双线性取样，坐标为墨卡托地图上的位置（0–1）；超出范围时为 NaN。 */
export function sampler({ zoom, left, top, size, elevations }: ElevationWindow) {
  const world = worldSize(zoom);
  return (mercatorX: number, mercatorY: number) => {
    const [x, y] = [mercatorX * world - 0.5 - left, mercatorY * world - 0.5 - top];
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    if (x0 < 0 || y0 < 0 || x0 >= size - 1 || y0 >= size - 1) return Number.NaN;
    const [fx, fy, i] = [x - x0, y - y0, y0 * size + x0];
    return (
      (1 - fy) * ((1 - fx) * elevations[i] + fx * elevations[i + 1]) +
      fy * ((1 - fx) * elevations[i + size] + fx * elevations[i + size + 1])
    );
  };
}

/** −1..1 → 0..255；0 恰为 128。先加后截断，比调用舍入函数快 */
const encodeSigned = (value: number) => (value * 127 + 128.5) | 0;
export const decodeSigned = (code: number) => (code - 128) / 127;

/** 各格法线的东、北分量 */
export function drawNormals({ size, elevations, ...window }: ElevationWindow) {
  const normals = new Uint8Array(size * size * 2).fill(encodeSigned(0));
  const { latitudes } = windowAxes({ ...window, size });
  for (let y = 1; y < size - 1; y++) {
    const scale = 1 / (2 * metersPerPixel(latitudes[y], window.zoom));
    for (let i = y * size + 1; i < (y + 1) * size - 1; i++) {
      const east = (elevations[i - 1] - elevations[i + 1]) * scale;
      const north = (elevations[i + size] - elevations[i - size]) * scale;
      const length = Math.sqrt(1 + east * east + north * north);
      normals[i * 2] = encodeSigned(east / length);
      normals[i * 2 + 1] = encodeSigned(north / length);
    }
  }
  return normals;
}

/** 查看天际线的方位数，以及沿每个方位查看的距离，像素 */
const HORIZONS = Array.from({ length: 8 }, (_, i) => {
  const azimuth = (i * Math.PI) / 4;
  return { east: Math.sin(azimuth), north: Math.cos(azimuth) };
});
const HORIZON_STEPS = [2, 4, 8, 16, 32, 64, 128, 256];

/**
 * 天空矢量：与坡面法线（东、北、上）点乘，得到天空光照到坡面的比例，开阔的平地为 1。
 * 由 Dozier 与 Frew 1990 的式 7b 整理而来：该式对法线是线性的，
 * V = 平均[cosS·sin²H + sinS·cos(φ−A)·(H − sinH·cosH)]，H 为方位 φ 上天际线的天顶角。
 * slopes 为各方位上天际线的坡度（高差比距离）。
 */
export function skyVector(slopes: ArrayLike<number>): Vec3 {
  let [east, north, up] = [0, 0, 0];
  for (let i = 0; i < HORIZONS.length; i++) {
    const slope = slopes[i];
    const cos2 = 1 / (1 + slope * slope);
    const sideways = Math.PI / 2 - Math.atan(slope) - slope * cos2;
    east += HORIZONS[i].east * sideways;
    north += HORIZONS[i].north * sideways;
    up += cos2;
  }
  return [east / HORIZONS.length, north / HORIZONS.length, up / HORIZONS.length];
}

function drawSky({ size, spacingM, elevations }: ElevationWindow) {
  const sky = new Uint8Array(SKY_SIZE ** 2 * 4);
  const rays = HORIZONS.map(({ east, north }) =>
    HORIZON_STEPS.map((step) => {
      const [dx, dy] = [Math.round(east * step), Math.round(-north * step)];
      return { dx, dy, perM: 1 / (Math.hypot(dx, dy) * spacingM) };
    }),
  );
  const slopes = new Float64Array(rays.length);
  const stride = size / SKY_SIZE;
  for (let row = 0; row < SKY_SIZE; row++)
    for (let column = 0; column < SKY_SIZE; column++) {
      const [x, y] = [(column + 0.5) * stride, (row + 0.5) * stride];
      const here = elevations[y * size + x];
      rays.forEach((ray, r) => {
        slopes[r] = 0;
        for (const { dx, dy, perM } of ray) {
          if (x + dx < 0 || y + dy < 0 || x + dx >= size || y + dy >= size) break;
          const slope = (elevations[(y + dy) * size + x + dx] - here) * perM;
          if (slope > slopes[r]) slopes[r] = slope;
        }
      });
      skyVector(slopes).forEach((value, c) => {
        sky[(row * SKY_SIZE + column) * 4 + c] = encodeSigned(value);
      });
    }
  return sky;
}

/** 海拔换算成与机位地面的高差 */
export function encodeHeights({ elevations }: ElevationWindow, groundElevationM: number) {
  const heights = new Uint16Array(elevations.length);
  let highestM = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < heights.length; i++) {
    const height = elevations[i] - groundElevationM;
    heights[i] = toHalf(height);
    if (height > highestM) highestM = height;
  }
  return { groundElevationM, heights, highestM };
}

/** 编码成供绘制的一级地形 */
export function encodeLevel(window: ElevationWindow, groundElevationM: number): GroundLevel {
  const { elevations: _, ...rest } = window;
  const [normals, sky] = [drawNormals(window), drawSky(window)];
  return { ...rest, ...encodeHeights(window, groundElevationM), normals, sky };
}

/** 编码的逆运算 */
export function decodeElevations({ heights, groundElevationM }: LevelHeights) {
  const elevations = new Float32Array(heights.length);
  for (let i = 0; i < heights.length; i++) elevations[i] = groundElevationM + fromHalf(heights[i]);
  return elevations;
}

/** 取回未编码的一级，供修改或重新计算；不含法线与天光 */
export function openLevel(level: LevelHeights): ElevationWindow {
  const { zoom, left, top, size, spacingM, outcrops, patches } = level;
  const elevations = decodeElevations(level);
  return { zoom, left, top, size, spacingM, outcrops, patches, elevations };
}

/** 同 groundHeightAt，但在四格之间线性插值，与着色器在近处的做法一致 */
export function smoothGroundAt(levels: LevelHeights[], latitude: number, longitude: number) {
  for (const { zoom, left, top, size, heights } of levels) {
    const [x, y] = toPixel(latitude, longitude, zoom);
    const [column, row] = [x - 0.5 - left, y - 0.5 - top];
    const [x0, y0] = [Math.floor(column), Math.floor(row)];
    if (x0 < 0 || y0 < 0 || x0 >= size - 1 || y0 >= size - 1) continue;
    const [fx, fy, i] = [column - x0, row - y0, y0 * size + x0];
    const [a, b, c, d] = [i, i + 1, i + size, i + size + 1].map((cell) => fromHalf(heights[cell]));
    return (1 - fy) * ((1 - fx) * a + fx * b) + fy * ((1 - fx) * c + fx * d);
  }
  return 0;
}

/** 某处地面相对机位地面的高度，取覆盖此处的最细一级；都不覆盖时为 0 */
export function groundHeightAt(levels: LevelHeights[], latitude: number, longitude: number) {
  for (const { zoom, left, top, size, heights } of levels) {
    const [x, y] = toPixel(latitude, longitude, zoom);
    const [column, row] = [Math.floor(x) - left, Math.floor(y) - top];
    if (column >= 0 && row >= 0 && column < size && row < size)
      return fromHalf(heights[row * size + column]);
  }
  return 0;
}
