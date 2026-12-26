import { type ElevationWindow, LEVEL_SIZE } from '../terrain/ground-levels.ts';
import type { MapWindow } from '../terrain/mercator.ts';

/** 林地图每格约 10 m，比最近一级地形细一倍；边长，格 */
export const COVER_SIZE = 1024;
/** 林冠高度图的一格合林地图的几格：含树冠的高程数据约 30 m 一格 */
const HEIGHT_CELL = 4;
export const HEIGHT_SIZE = COVER_SIZE / HEIGHT_CELL;

/*
 * 含树冠的高程（Copernicus GLO-30）与去掉树冠的地面高程之差，随林冠高度变化。雷达会穿入树冠，
 * 因此偏低。由美国 18 处林地与激光雷达（120 m 见方中第 90 百分位的树高）对照求得，
 * 均方根误差 6.2 m，见 docs/rendering.md。
 */
const HEIGHT_AT_ZERO_M = 13.3;
const HEIGHT_PER_M = 0.77;
/** 没有去掉树冠的地面高程时取这么高，即上述各处的平均；均方根误差 7.6 m */
export const TYPICAL_HEIGHT_M = 20;
/** 只有含树冠的高程时，地面在林中已经比实际高出这么多，米 */
export const INCLUDED_M = (TYPICAL_HEIGHT_M - HEIGHT_AT_ZERO_M) / HEIGHT_PER_M;
const HEIGHT_RANGE_M = [4, 70] as const;
/** 在这么多格以内取平均：单格的误差有好几米 */
const AVERAGED_CELLS = 2;

/** 四周哪里是树林 */
export interface TreeCover {
  window: MapWindow;
  /** 逐行排列，是树林的为 1 */
  trees: Uint8Array;
}

/** 林地图以地形窗口的中心为中心，格与格对齐 */
export const coverWindow = ({ zoom, left, top }: MapWindow): MapWindow => ({
  zoom: zoom + 1,
  left: 2 * left + LEVEL_SIZE - COVER_SIZE / 2,
  top: 2 * top + LEVEL_SIZE - COVER_SIZE / 2,
  size: COVER_SIZE,
});

/** 某处的林冠高度，坐标为林地图的格；双线性插值 */
export type CanopyHeight = (column: number, row: number) => number;

/** surface 为含树冠的高程，每格合林地图的 HEIGHT_CELL 格，没有数据处为 NaN；没有时处处取一般的高度 */
export function canopyHeights(
  { trees }: TreeCover,
  ground: ElevationWindow,
  surface: Float32Array | null,
): CanopyHeight {
  const size = HEIGHT_SIZE;
  if (!surface) return () => TYPICAL_HEIGHT_M;
  const excess = new Float32Array(size * size).fill(Number.NaN);
  const inset = (LEVEL_SIZE - COVER_SIZE / 2) / 2;
  for (let row = 0; row < size; row++)
    for (let column = 0; column < size; column++) {
      let wooded = 0;
      for (let y = 0; y < HEIGHT_CELL; y++)
        for (let x = 0; x < HEIGHT_CELL; x++)
          wooded += trees[(row * HEIGHT_CELL + y) * COVER_SIZE + column * HEIGHT_CELL + x];
      // 林缘的一格里混有空地
      if (wooded < HEIGHT_CELL ** 2) continue;
      let level = 0;
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) // biome-ignore format: 四格的位置
        level +=
          ground.elevations[(inset + 2 * row + y) * ground.size + inset + 2 * column + x] / 4;
      excess[row * size + column] = surface[row * size + column] - level;
    }
  const heights = new Float32Array(size * size);
  for (let row = 0; row < size; row++)
    for (let column = 0; column < size; column++)
      heights[row * size + column] = heightFrom(meanAround(excess, column, row));
  return (column, row) => {
    const [x, y] = [column, row].map((at) =>
      Math.min(size - 1.001, Math.max(0, at / HEIGHT_CELL - 0.5)),
    );
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    const [fx, fy, i] = [x - x0, y - y0, y0 * size + x0];
    return (
      (1 - fy) * ((1 - fx) * heights[i] + fx * heights[i + 1]) +
      fy * ((1 - fx) * heights[i + size] + fx * heights[i + size + 1])
    );
  };
}

/** 由两种高程之差推算林冠有多高；不知道时取一般的高度 */
export const heightFrom = (excessM: number) =>
  Number.isNaN(excessM)
    ? TYPICAL_HEIGHT_M
    : Math.min(
        HEIGHT_RANGE_M[1],
        Math.max(HEIGHT_RANGE_M[0], HEIGHT_AT_ZERO_M + HEIGHT_PER_M * excessM),
      );

/** 附近各格的平均，不计没有数据的；都没有时为 NaN */
function meanAround(values: Float32Array, column: number, row: number) {
  let [sum, count] = [0, 0];
  const within = (at: number) => [
    Math.max(0, at - AVERAGED_CELLS),
    Math.min(HEIGHT_SIZE - 1, at + AVERAGED_CELLS),
  ];
  const [[left, right], [top, bottom]] = [within(column), within(row)];
  for (let y = top; y <= bottom; y++)
    for (let x = left; x <= right; x++) {
      const value = values[y * HEIGHT_SIZE + x];
      if (Number.isNaN(value)) continue;
      sum += value;
      count++;
    }
  return sum / count;
}

/** 这么远以内逐棵画出，地面不抬高，米。大于随处走动的范围，走开后近处仍是真的树 */
export const STAND_REACH_M = 450;
/** 这么远以内，抬高的地面上还立着一棵棵树冠，米 */
export const CROWN_REACH_M = 1_500;
/** 有树冠立在上面时，地面只抬到林冠高度的这一比例 */
const UNDER_CROWNS = 0.6;

/**
 * 远处的树林：把地面抬到林冠的高度。结果与 ground 逐格对应，为抬高的米数。
 * center 为机位在 ground 窗口中的位置，格；includedM 为其中已经含有的树冠的高度；
 * isCleared 判断窗口中的某格是否为路面。
 */
export function canopyLift(
  { trees }: TreeCover,
  heightAt: CanopyHeight,
  ground: MapWindow & { spacingM: number },
  {
    center: [centerX, centerY],
    includedM,
    isCleared,
  }: {
    center: readonly [x: number, y: number];
    includedM: number;
    isCleared: (column: number, row: number) => boolean;
  },
) {
  const lift = new Float32Array(ground.size ** 2);
  const inset = (LEVEL_SIZE - COVER_SIZE / 2) / 2;
  /** 四周都是树林的格才抬高，陡直的边缘便藏在最外一排树的后面 */
  const isInside = (column: number, row: number) => {
    for (let y = row - 1; y <= row + 2; y++)
      for (let x = column - 1; x <= column + 2; x++) if (!trees[y * COVER_SIZE + x]) return false;
    return true;
  };
  for (let row = 1; row < COVER_SIZE / 2 - 1; row++)
    for (let column = 1; column < COVER_SIZE / 2 - 1; column++) {
      if (!trees[2 * row * COVER_SIZE + 2 * column] || !isInside(2 * column, 2 * row)) continue;
      const [x, y] = [inset + column, inset + row];
      const away = ground.spacingM * Math.hypot(x + 0.5 - centerX, y + 0.5 - centerY);
      if (away < STAND_REACH_M || isCleared(x, y)) continue;
      const share = away < CROWN_REACH_M ? UNDER_CROWNS : 1;
      const height = share * heightAt(2 * column + 1, 2 * row + 1) - includedM;
      lift[y * ground.size + x] = Math.max(0, height);
    }
  return lift;
}

/**
 * 立着树的地方，林下有多荫蔽，0–255：四周都是树时最暗，林缘与空地较亮。
 * 与 ground 逐格对应；更远处的地面已抬到林冠，不再变暗。
 */
export function closenessOf(
  { trees }: TreeCover,
  ground: MapWindow & { spacingM: number },
  [centerX, centerY]: readonly [x: number, y: number],
) {
  const closeness = new Uint8Array(ground.size ** 2);
  const inset = (LEVEL_SIZE - COVER_SIZE / 2) / 2;
  const reach = Math.ceil(STAND_REACH_M / ground.spacingM);
  const [middleX, middleY] = [Math.floor(centerX), Math.floor(centerY)];
  const last = COVER_SIZE / 2 - 2;
  for (let y = middleY - reach; y <= middleY + reach; y++)
    for (let x = middleX - reach; x <= middleX + reach; x++) {
      const [column, row] = [x - inset, y - inset];
      if (column < 1 || row < 1 || column > last || row > last) continue;
      if (Math.hypot(x + 0.5 - centerX, y + 0.5 - centerY) > reach) continue;
      let sum = 0;
      for (let v = 2 * row - 1; v <= 2 * row + 2; v++)
        for (let u = 2 * column - 1; u <= 2 * column + 2; u++) sum += trees[v * COVER_SIZE + u];
      closeness[y * ground.size + x] = (255 * sum) / 16;
    }
  return closeness;
}
