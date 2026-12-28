import type { Point } from '../photometry/pollution-atlas.ts';
import { type LevelHeights, smoothGroundAt } from '../terrain/ground-levels.ts';
import { metersPerPixel, toMercator, worldSize } from '../terrain/mercator.ts';
import type { LandmarkShape } from './landmark-file.ts';

/** 每格这么宽，米；太大的礁石放宽到不超过 MOST_CELLS 格 */
const STEP_M = 0.5;
const MOST_CELLS = 250_000;
/** 上面不足两倍这么宽的站不住人，例如鸟居的柱子，米 */
const FOOTHOLD_M = 1;

/**
 * 海中的礁石与陆上的山头上站得住人的高度。地形在它们的占地以内削低了（见 grounds.ts），
 * 站上去时脚下的高度须由模型得知，否则眼睛会落进礁石里。
 */
export interface Outcrop {
  /** 西北角那一格的中心，墨卡托地图上的位置 */
  left: number;
  top: number;
  /** 一格在墨卡托地图上的宽度 */
  step: number;
  columns: number;
  /** 海拔，米，自西北角起逐行排列；水面为 0 */
  topsM: Float32Array;
}

/** 竖直的一条线穿过模型表面之处；向上走时，turn 为 1 是进入，−1 是离开 */
interface Crossing {
  z: number;
  turn: number;
}

/** 由水下连着的岩石的顶。悬在头上的不算：拱洞的顶、鸟居的横梁 */
function standOn(crossings: Crossing[]) {
  // 有的模型去掉了水下的底面，出多于进，多出的都由水下算起
  let depth = Math.max(0, -crossings.reduce((sum, { turn }) => sum + turn, 0));
  let [bottom, standing] = [0, 0];
  for (const { z, turn } of crossings.sort((a, b) => a.z - b.z)) {
    if (depth === 0) bottom = z;
    depth += turn;
    if (bottom > standing) break;
    if (depth === 0) standing = Math.max(standing, z);
  }
  return standing;
}

/** 点在 ab 的哪一侧。两端的次序固定，相邻的三角形在公共的边上才不会都算或都漏 */
function sideOf(ax: number, ay: number, bx: number, by: number, x: number, y: number) {
  const isSwapped = ax > bx || (ax === bx && ay > by);
  const [px, py, qx, qy] = isSwapped ? [bx, by, ax, ay] : [ax, ay, bx, by];
  // 恰在边上的，只算进其中一个
  const side = (qx - px) * (y - py) - (qy - py) * (x - px) || Number.MIN_VALUE;
  return isSwapped ? -side : side;
}

/** 沿行与列各取 reach 格以内的最小或最大值 */
function spread(
  values: Float32Array,
  columns: number,
  reach: number,
  pick: (...values: number[]) => number,
) {
  const rows = values.length / columns;
  const along = (
    source: Float32Array,
    stride: number,
    count: number,
    position: (i: number) => number,
  ) =>
    source.map((_, i) => {
      const at = position(i);
      let best = source[i];
      for (let k = Math.max(-reach, -at); k <= Math.min(reach, count - 1 - at); k++)
        best = pick(best, source[i + k * stride]);
      return best;
    });
  const across = along(values, 1, columns, (i) => i % columns);
  return along(across, columns, rows, (i) => Math.floor(i / columns));
}

/** 由模型得到礁石的顶面；它的原点在海面上 */
export function outcropOf({ positions, indices }: LandmarkShape, at: Point): Outcrop {
  const [low, high] = [
    [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY],
    [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY],
  ];
  for (let i = 0; i < positions.length; i++)
    if (i % 3 < 2) {
      low[i % 3] = Math.min(low[i % 3], positions[i]);
      high[i % 3] = Math.max(high[i % 3], positions[i]);
    }
  const [width, depth] = [high[0] - low[0], high[1] - low[1]];
  const stepM = Math.max(STEP_M, Math.sqrt((width * depth) / MOST_CELLS));
  const [columns, rows] = [width, depth].map((length) => Math.ceil(length / stepM) + 1);
  const crossings = new Map<number, Crossing[]>();
  for (let i = 0; i < indices.length; i += 3) {
    const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = [0, 1, 2].map((k) => {
      const corner = 3 * indices[i + k];
      return positions.subarray(corner, corner + 3);
    });
    const twice = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (twice === 0) continue;
    const first = Math.ceil((Math.min(ax, bx, cx) - low[0]) / stepM);
    const last = Math.floor((Math.max(ax, bx, cx) - low[0]) / stepM);
    const upper = Math.ceil((high[1] - Math.max(ay, by, cy)) / stepM);
    const lower = Math.floor((high[1] - Math.min(ay, by, cy)) / stepM);
    for (let row = upper; row <= lower; row++)
      for (let column = first; column <= last; column++) {
        const [x, y] = [low[0] + column * stepM, high[1] - row * stepM];
        const sides = [
          sideOf(bx, by, cx, cy, x, y),
          sideOf(cx, cy, ax, ay, x, y),
          sideOf(ax, ay, bx, by, x, y),
        ];
        if (!sides.every((side) => side >= 0 === twice > 0)) continue;
        const cell = row * columns + column;
        const z = (sides[0] * az + sides[1] * bz + sides[2] * cz) / twice;
        const crossing = { z, turn: twice > 0 ? -1 : 1 };
        const known = crossings.get(cell);
        if (known) known.push(crossing);
        else crossings.set(cell, [crossing]);
      }
  }
  const tops = new Float32Array(columns * rows);
  for (const [cell, list] of crossings) tops[cell] = standOn(list);
  const reach = Math.ceil(FOOTHOLD_M / stepM);
  const topsM = spread(spread(tops, columns, reach, Math.min), columns, reach, Math.max);

  const [x, y] = toMercator(at.latitude, at.longitude);
  const worldM = metersPerPixel(at.latitude, 0) * worldSize(0);
  return {
    left: x + low[0] / worldM,
    top: y - high[1] / worldM,
    step: stepM / worldM,
    columns,
    topsM,
  };
}

/** 某处礁石的顶，海拔，米；没有礁石时为负无穷 */
export function outcropAt(outcrops: Outcrop[] | undefined, { latitude, longitude }: Point) {
  const [x, y] = toMercator(latitude, longitude);
  let highest = Number.NEGATIVE_INFINITY;
  for (const { left, top, step, columns, topsM } of outcrops ?? []) {
    const [across, down] = [(x - left) / step, (y - top) / step];
    const [column, row] = [Math.floor(across), Math.floor(down)];
    if (column < 0 || row < 0 || column >= columns - 1 || (row + 2) * columns > topsM.length)
      continue;
    const [fx, fy, i] = [across - column, down - row, row * columns + column];
    const height =
      (1 - fy) * ((1 - fx) * topsM[i] + fx * topsM[i + 1]) +
      fy * ((1 - fx) * topsM[i + columns] + fx * topsM[i + columns + 1]);
    if (height > 0) highest = Math.max(highest, height);
  }
  return highest;
}

/** 站在此处时脚下的高度，与 smoothGroundAt 同一零点：礁石的顶，没有礁石时为地形 */
export const footholdAt = (levels: LevelHeights[], at: Point) =>
  Math.max(
    smoothGroundAt(levels, at.latitude, at.longitude),
    outcropAt(levels[0].outcrops, at) - levels[0].groundElevationM,
  );
