import { toMercator } from '../terrain/mercator.ts';
import type { Ring } from './outline.ts';

/** 收录这么高以上的楼，米 */
export const LEAST_TALL_M = 100;
/** 按墨卡托瓦片分块，8 级在中纬度约 130 km 见方 */
export const HIGH_RISE_ZOOM = 8;
const TILES = 2 ** HIGH_RISE_ZOOM;
/** 坐标的单位，度；约 1 m */
const UNIT = 1e-5;
const DEGREE = Math.PI / 180;

/**
 * 楼的一段：底面与顶端离地的高度，以及顶上收拢成尖的一截有多高，米；
 * 然后是轮廓的第一点，以及此后各点与前一点之差，经度在前。
 */
export type Section = [bottomM: number, topM: number, spireM: number, ...outline: number[]];
/** 一栋楼；guessed 为 1 表示高度由层数推算 */
export type HighRise = [name: string | null, guessed: 0 | 1, ...sections: Section[]];

export const tileName = (x: number, y: number) => `${x}-${y}`;

const tileAt = (latitude: number, longitude: number) =>
  toMercator(latitude, longitude).map((value) => Math.floor(value * TILES));

export const tileOf = (latitude: number, longitude: number) => {
  const [x, y] = tileAt(latitude, longitude);
  return tileName(x, y);
};

/** 四周 reachM 以内的各块 */
export function tilesWithin(latitude: number, longitude: number, reachM: number) {
  const north = reachM / 6.37e6;
  const east = north / Math.max(0.05, Math.cos(Math.abs(latitude) + north));
  const [x0, y0] = tileAt(Math.min(1.48, latitude + north), longitude - east);
  const [x1, y1] = tileAt(Math.max(-1.48, latitude - north), longitude + east);
  const names: string[] = [];
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) names.push(tileName((x + TILES) % TILES, y));
  return names;
}

/** 经纬度（度）→ 逐点的差 */
export function packOutline(outline: [longitude: number, latitude: number][]) {
  let [x, y] = [0, 0];
  return outline.flatMap((point) => {
    const [east, north] = point.map((degrees) => Math.round(degrees / UNIT));
    const step = [east - x, north - y];
    [x, y] = [east, north];
    return step;
  });
}

/** 轮廓各点的经纬度，弧度 */
export function unpackOutline([, , , ...steps]: Section) {
  const points: { latitude: number; longitude: number }[] = [];
  let [x, y] = [0, 0];
  for (let i = 0; i < steps.length; i += 2) {
    x += steps[i];
    y += steps[i + 1];
    points.push({ latitude: y * UNIT * DEGREE, longitude: x * UNIT * DEGREE });
  }
  return points;
}

/** 去掉偏离不到 tolerance 的拐角。Douglas–Peucker 算法 */
export function simplify(ring: Ring, tolerance: number): Ring {
  const keep = (from: number, to: number): Ring => {
    const [a, b] = [ring[from], ring[to % ring.length]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const length = Math.hypot(dx, dy);
    let [farthest, most] = [from, tolerance];
    for (let i = from + 1; i < to; i++) {
      const [px, py] = [ring[i].x - a.x, ring[i].y - a.y];
      const away = length > 0 ? Math.abs(px * dy - py * dx) / length : Math.hypot(px, py);
      if (away > most) [farthest, most] = [i, away];
    }
    return farthest === from ? [a] : [...keep(from, farthest), ...keep(farthest, to)];
  };
  // 从相距最远的一点分成两半，否则首尾相同，无从比较
  const spread = ring.map(({ x, y }) => Math.hypot(x - ring[0].x, y - ring[0].y));
  const middle = spread.indexOf(Math.max(...spread));
  return middle === 0 ? ring : [...keep(0, middle), ...keep(middle, ring.length)];
}
