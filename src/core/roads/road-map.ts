import { LEVEL_SIZE } from '../terrain/ground-levels.ts';
import { type MapWindow, metersPerPixel, toPixel, worldSize } from '../terrain/mercator.ts';
import { type RoadLine, SURFACE } from './road-line.ts';

/** 由近到远三级，每格约 1、2、4 m；更远处的路，影像已分得清 */
export const ROAD_ZOOMS = [16, 15, 14];
/** 最近一级能记下的最大距离，米；此后逐级加倍 */
export const ROAD_REACH_M = 10;
/** 宽度的一半以 0.25 m 计，与种类合为一个字节 */
export const WIDTH_STEPS_PER_M = 4;
export const KIND_SHIFT = 5;
const WIDTH_MASK = (1 << KIND_SHIFT) - 1;

/** 离路边多远以内仍须记下距离：抗锯齿时要向外看几格 */
const BESIDE_M = 3;
const BESIDE_CELLS = 3;

/**
 * 一级道路图：每格离最近的路的中心线多远，以及它是什么样的路。距离以 128 为 0，两侧一正一负：
 * 若只记远近，中心线处便是一道折线，在格与格之间插值后画不出连续的中线。
 */
export interface RoadLevel {
  window: MapWindow;
  distances: Uint8Array;
  /** 距离的下一个字节：只有 8 位时，十几厘米宽的标线近看会摆动 */
  remainders: Uint8Array;
  kinds: Uint8Array;
}

export const roadWindow = (latitude: number, longitude: number, zoom: number): MapWindow => {
  const [x, y] = toPixel(latitude, longitude, zoom);
  const half = LEVEL_SIZE / 2;
  return { zoom, left: Math.round(x) - half, top: Math.round(y) - half, size: LEVEL_SIZE };
};

/** 从头到尾大致向东，几段路首尾相接时，两侧的正负才大多一致 */
const eastward = (points: RoadLine['points']) =>
  points[0][0] <= points[points.length - 1][0] ? points : [...points].reverse();

/**
 * 记下距离而不是直接画出路面，着色器便能在任何远近给出锐利的路缘与标线。
 * 几条路重叠时，取路缘离得最远的一条：路口以内看不到标线。
 */
export function drawRoads(window: MapWindow, lines: RoadLine[], latitude: number): RoadLevel {
  const { zoom, left, top, size } = window;
  const [world, spacingM] = [worldSize(zoom), metersPerPixel(latitude, zoom)];
  const scale = 127 / (ROAD_REACH_M * 2 ** (ROAD_ZOOMS[0] - zoom));
  const distances = new Uint8Array(size * size).fill(255);
  const remainders = new Uint8Array(size * size);
  const kinds = new Uint8Array(size * size);
  /** 到路缘的距离，路面以内为负，米 */
  const edges = new Float32Array(size * size).fill(Number.POSITIVE_INFINITY);
  for (const { points: drawn, halfWidthM, surface } of lines) {
    const points = eastward(drawn);
    const width = Math.min(WIDTH_MASK, Math.round(halfWidthM * WIDTH_STEPS_PER_M));
    const kind = (SURFACE[surface] << KIND_SHIFT) | width;
    const around = (halfWidthM + BESIDE_M) / spacingM + BESIDE_CELLS;
    for (let i = 1; i < points.length; i++) {
      // 格的中心为整数
      const [ax, ay] = [
        points[i - 1][0] * world - left - 0.5,
        points[i - 1][1] * world - top - 0.5,
      ];
      const [bx, by] = [points[i][0] * world - left - 0.5, points[i][1] * world - top - 0.5];
      const [dx, dy] = [bx - ax, by - ay];
      const perLength2 = 1 / Math.max(1e-9, dx * dx + dy * dy);
      const [west, east] = [Math.min(ax, bx) - around, Math.max(ax, bx) + around];
      const [north, south] = [Math.min(ay, by) - around, Math.max(ay, by) + around];
      const [x0, x1] = [Math.max(0, Math.ceil(west)), Math.min(size - 1, Math.floor(east))];
      for (let y = Math.max(0, Math.ceil(north)); y <= Math.min(size - 1, south); y++)
        for (let x = x0; x <= x1; x++) {
          const along = ((x - ax) * dx + (y - ay) * dy) * perLength2;
          const t = Math.min(1, Math.max(0, along));
          const [ox, oy] = [x - ax - t * dx, y - ay - t * dy];
          const distance = Math.sqrt(ox * ox + oy * oy) * spacingM;
          const at = y * size + x;
          if (distance - halfWidthM >= edges[at]) continue;
          edges[at] = distance - halfWidthM;
          const offset = Math.min(127, distance * scale);
          const code = 128 + (ox * dy > oy * dx ? offset : -offset);
          distances[at] = code;
          remainders[at] = (code % 1) * 256;
          kinds[at] = kind;
        }
    }
  }
  return { window, distances, remainders, kinds };
}
