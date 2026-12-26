import { fromHalf } from '../math/half-float.ts';
import { decodeSigned, type GroundLevel } from './ground-levels.ts';
import { BARE, isSeen, SNOW } from './snow-survey.ts';

/** 坡面：海拔与法线的东、北分量 */
interface Slope {
  elevationM: number;
  east: number;
  north: number;
}

/** 由海拔与坡面朝向推算积雪概率的对数几率 */
type SnowModel = [base: number, perKm: number, north: number, east: number];

/** 分析雪线的范围：足以包含各种海拔与坡向，又不至于跨越不同的气候 */
export const REGION_RADIUS_M = 24_000;
/** 拟合所用的格数；更多不会改变结果，只会更慢 */
const FIT_SAMPLES = 40_000;
/** 看清的格子少于此数时不推算 */
const FEWEST_SAMPLES = 400;
const ITERATIONS = 12;
/** 各系数向 0 收缩的强度，只在几乎全是雪或全无雪时起作用 */
const SHRINKAGE = 1;

/** 分析积雪所需的地形 */
export type Slopes = Pick<GroundLevel, 'groundElevationM' | 'heights' | 'normals'>;

const slopeAt = ({ groundElevationM, heights, normals }: Slopes, i: number): Slope => ({
  elevationM: groundElevationM + fromHalf(heights[i]),
  east: decodeSigned(normals[i * 2]),
  north: decodeSigned(normals[i * 2 + 1]),
});

const features = ({ elevationM, east, north }: Slope): SnowModel => [
  1,
  elevationM / 1000,
  north,
  east,
];
const dot = (a: readonly number[], b: readonly number[]) =>
  a.reduce((sum, value, i) => sum + value * b[i], 0);
const logistic = (t: number) => 1 / (1 + Math.exp(-t));

interface Sample extends Slope {
  snowy: boolean;
}

/** 均匀抽取看清了的格子 */
function sampleGround(slopes: Slopes, ground: Uint8Array): Sample[] {
  const seen = ground.reduce((count, state) => count + (isSeen(state) ? 1 : 0), 0);
  const stride = Math.max(1, Math.floor(seen / FIT_SAMPLES));
  const samples: Sample[] = [];
  let n = 0;
  ground.forEach((state, i) => {
    if (isSeen(state) && n++ % stride === 0)
      samples.push({ ...slopeAt(slopes, i), snowy: state === SNOW });
  });
  return samples;
}

/** 高斯消元，解对称正定方程组 */
function solve(matrix: number[][], values: number[]) {
  const rows = matrix.map((row, i) => [...row, values[i]]);
  rows.forEach((pivot, i) => {
    rows.forEach((row, j) => {
      if (j === i) return;
      const factor = row[i] / pivot[i];
      for (let k = i; k < row.length; k++) row[k] -= factor * pivot[k];
    });
  });
  return rows.map((row, i) => row[row.length - 1] / row[i]);
}

/** 逻辑回归，以牛顿法求解 */
function fitSnow(samples: Sample[]): SnowModel {
  const rows = samples.map(features);
  const model: SnowModel = [0, 0, 0, 0];
  for (let n = 0; n < ITERATIONS; n++) {
    const gradient = model.map((value, a) => (a === 0 ? 0 : -SHRINKAGE * value));
    const curvature = model.map((_, a) => model.map((_, b) => (a === b ? SHRINKAGE : 0)));
    rows.forEach((row, i) => {
      const p = logistic(dot(row, model));
      const residual = (samples[i].snowy ? 1 : 0) - p;
      const weight = p * (1 - p);
      for (let a = 0; a < row.length; a++) {
        gradient[a] += row[a] * residual;
        for (let b = 0; b < row.length; b++) curvature[a][b] += weight * row[a] * row[b];
      }
    });
    solve(curvature, gradient).forEach((step, a) => {
      model[a] += step;
    });
  }
  return model;
}

export type SnowPattern =
  /** 没有看清过地面，积雪全由雪深推算 */
  | { kind: 'unseen' }
  /** 四周没有雪，或到处是雪 */
  | { kind: 'none' }
  | { kind: 'everywhere' }
  /** 有雪，但与海拔关系不大，例如刚下过雪、树林与开阔地相间 */
  | { kind: 'scattered' }
  /** 南北坡的雪线落在四周地形的海拔范围之外时为 null */
  | { kind: 'line'; elevationM: number; northM: number | null; southM: number | null };

/** 积雪面积低于此比例，或高于其补数，便视为没有雪或全是雪 */
const NEGLIGIBLE = 0.005;
/**
 * 海拔每升高 1 km，积雪的对数几率至少增加这么多，才算有雪线：约相当于有雪比例在 1.1 km 内
 * 由四分之一升到四分之三。八座山的统计见 docs/rendering.md。
 */
const CLEAR_LINE = 2;
/** 南北坡的雪线以 30° 的坡面为准：法线的北分量 */
const NORTH_FACING = 0.5;

function describe(samples: Sample[], share: number, [base, perKm, north]: SnowModel): SnowPattern {
  if (share <= NEGLIGIBLE) return { kind: 'none' };
  if (share >= 1 - NEGLIGIBLE) return { kind: 'everywhere' };
  /** 雪线：一半地面有雪的海拔 */
  const line = (facing: number) => (-1000 * (base + north * facing)) / perKm;
  const elevations = samples.map(({ elevationM }) => elevationM).sort((a, b) => a - b);
  const [lowest, highest] = [elevations[0], elevations[elevations.length - 1]];
  if (perKm < CLEAR_LINE || line(0) > highest) return { kind: 'scattered' };
  if (line(0) < lowest) return { kind: 'everywhere' };
  const within = (elevationM: number) =>
    elevationM >= lowest && elevationM <= highest ? elevationM : null;
  return {
    kind: 'line',
    elevationM: line(0),
    northM: within(line(NORTH_FACING)),
    southM: within(line(-NORTH_FACING)),
  };
}

export interface SnowAnalysis {
  /** 看清的部分中，积雪面积的比例 */
  share: number;
  pattern: SnowPattern;
  model: SnowModel;
}

/** 由看清的部分分析积雪的分布；看清的太少时为 null。 */
export function analyseSnow(slopes: Slopes, ground: Uint8Array): SnowAnalysis | null {
  const samples = sampleGround(slopes, ground);
  if (samples.length < FEWEST_SAMPLES) return null;
  const model = fitSnow(samples);
  const share = samples.filter(({ snowy }) => snowy).length / samples.length;
  return { share, pattern: describe(samples, share, model), model };
}

/**
 * 概率 → 覆盖比例。实际的地面大多不是有雪便是没有，照概率着色会灰蒙蒙一片，
 * 因此只在概率居中的一段过渡。
 */
const cleave = (p: number) => Math.min(1, Math.max(0, 2 * p - 0.5));

/** 各格被雪覆盖的比例，0–255：看清的照实，没看清的按模型推算；没有模型时当作没有雪。 */
export function completeSnow(slopes: Slopes, ground: Uint8Array, model?: SnowModel) {
  return ground.map((state, i) => {
    if (state === SNOW) return 255;
    if (state === BARE || !model) return 0;
    return Math.round(255 * cleave(logistic(dot(features(slopeAt(slopes, i)), model))));
  });
}

/**
 * 把边界摊到约三格宽，供着色器在其间按地表细节勾出雪缘：影像每格 20 米以上，边界本就只能定到这个程度。
 * 横竖各作一次 1-2-1 平均。
 */
export function soften(cover: Uint8Array, size: number) {
  const pass = (source: Uint8Array, stride: number) => {
    const result = source.slice();
    for (let i = stride; i < source.length - stride; i++)
      result[i] = (source[i - stride] + 2 * source[i] + source[i + stride] + 2) >> 2;
    return result;
  };
  return pass(pass(cover, 1), size);
}
