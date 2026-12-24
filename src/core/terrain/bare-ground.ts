import type { ElevationWindow } from './ground-levels.ts';

/*
 * 全球的高程数据测的是地表，30 m 见方内的楼高混在其中，城市的地面因此偏高。
 * 以下常数由七座城市与激光雷达测得的地面对照选定，见 docs/rendering.md。
 */
/** 这么远以内总有街道、公园或水面，那里的高程接近真正的地面，米 */
const OPEN_WITHIN_M = 300;
/** 开运算的结果是一级级平台，在这么远以内取平均，米 */
const LEVEL_WITHIN_M = 120;
/** 楼高对高程的影响摊开的宽度，米 */
const SMEAR_M = 75;
/** 降低的幅度不超过楼房摊平后厚度的几倍；没有楼的山脊因此不会被削掉 */
const MOST = 2;
/** 至多降低不到这么多时不必修正：高程数据本身的误差就有这么大，米 */
const NEGLIGIBLE_M = 2;

/** 对每行、每列分别处理：line 前后各延长了 reach 格 */
function byLines(
  data: Float32Array,
  size: number,
  reach: number,
  change: (line: Float32Array) => void,
) {
  const result = data.slice();
  const line = new Float32Array(size + 2 * reach);
  for (const [step, stride] of [
    [1, size],
    [size, 1],
  ])
    for (let n = 0; n < size; n++) {
      const start = n * stride;
      for (let i = 0; i < line.length; i++)
        line[i] = result[start + Math.min(size - 1, Math.max(0, i - reach)) * step];
      change(line);
      for (let i = 0; i < size; i++) result[start + i * step] = line[i];
    }
  return result;
}

/** 边长 2·reach + 1 的正方形内的极值。窗口逐次加倍，用时与边长几乎无关 */
function extreme(
  data: Float32Array,
  size: number,
  reach: number,
  pick: (a: number, b: number) => number,
) {
  const full = 2 * reach + 1;
  return byLines(data, size, reach, (line) => {
    let width = 1;
    const widen = (by: number) => {
      for (let i = 0; i < line.length - by; i++) line[i] = pick(line[i], line[i + by]);
    };
    for (; width * 2 <= full; width *= 2) widen(width);
    if (width < full) widen(full - width);
  });
}

/** 边长 2·reach + 1 的正方形内的平均值 */
function average(data: Float32Array, size: number, reach: number) {
  const full = 2 * reach + 1;
  return byLines(data, size, reach, (line) => {
    let sum = 0;
    for (let i = 0; i < full - 1; i++) sum += line[i];
    for (let i = 0; i < size; i++) {
      sum += line[i + full - 1];
      const first = line[i];
      line[i] = sum / full;
      sum -= first;
    }
  });
}

/** 各格中的楼房摊平后有多厚 */
export class BuildingBulk {
  readonly thicknessM: Float32Array;

  constructor(private readonly level: Pick<ElevationWindow, 'size' | 'spacingM'>) {
    this.thicknessM = new Float32Array(level.size ** 2);
  }

  /** 体积平摊在外接矩形上；坐标为格，由西北角算起 */
  add(west: number, east: number, north: number, south: number, volumeM3: number) {
    const { size, spacingM } = this.level;
    const [x0, x1, y0, y1] = [west, east, north, south].map(Math.floor);
    const share = volumeM3 / spacingM ** 2 / ((x1 - x0 + 1) * (y1 - y0 + 1));
    for (let y = Math.max(0, y0); y <= Math.min(size - 1, y1); y++)
      for (let x = Math.max(0, x0); x <= Math.min(size - 1, x1); x++)
        this.thicknessM[y * size + x] += share;
  }
}

/**
 * 从地表的高程中去掉楼高：降到附近空旷处的高度（形态学开运算，斜坡不受影响），
 * 但不低于楼高所能解释的程度。几乎没有改动时为 null。
 */
export function bareGround(
  { size, spacingM, elevations }: ElevationWindow,
  { thicknessM }: BuildingBulk,
) {
  const cells = (metres: number) => Math.max(1, Math.round(metres / spacingM));
  const reach = cells(OPEN_WITHIN_M);
  const steps = extreme(extreme(elevations, size, reach, Math.min), size, reach, Math.max);
  const open = average(steps, size, cells(LEVEL_WITHIN_M));
  const smear = cells(SMEAR_M / 2);
  const bulk = average(average(thicknessM, size, smear), size, smear);
  let most = 0;
  const ground = elevations.map((elevation, i) => {
    const excess = Math.max(0, Math.min(elevation - open[i], MOST * bulk[i]));
    most = Math.max(most, excess);
    return elevation - excess;
  });
  return most < NEGLIGIBLE_M ? null : ground;
}
