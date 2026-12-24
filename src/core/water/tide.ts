import { RAD } from '../math/vec3.ts';

const HOUR_MS = 3_600_000;
const J2000_MS = Date.UTC(2000, 0, 1, 12);
const CENTURY_MS = 36_525 * 24 * HOUR_MS;

type Complex = [real: number, imaginary: number];
const times = ([a, b]: Complex, [c, d]: Complex): Complex => [a * c - b * d, a * d + b * c];
const conjugate = ([a, b]: Complex): Complex => [a, -b];
const polar = (f: number, u: number): Complex => [f * Math.cos(u), f * Math.sin(u)];

/** 平太阳时角 T（子夜为 180°）、月与日的平黄经 s 与 h、月与日近地点的黄经 p 与 p1，弧度；Meeus《天文算法》第 25、47 章 */
function astronomicalAngles(timeMs: number) {
  const t = (timeMs - J2000_MS) / CENTURY_MS;
  const angles = [
    180 + (15 * (timeMs % (24 * HOUR_MS))) / HOUR_MS,
    218.3164477 + 481_267.88123421 * t,
    280.46646 + 36_000.76983 * t,
    83.3532465 + 4_069.0137287 * t,
    282.93735 + 1.71946 * t,
  ];
  return angles.map((degrees) => degrees * RAD);
}

const OBLIQUITY = 23.4393 * RAD;
const MOON_INCLINATION = 5.145 * RAD;

/**
 * 月球轨道的交点以 18.6 年为周期退行，各月球分潮随之强弱变化，以 f·e^(iu) 表示。
 * Schureman 1958 的式 73–78、227、235，符号同 https://cnes.github.io/aviso-fes/theory/nodal_corrections.html
 */
function nodalFactors(timeMs: number) {
  const node = (125.04452 - (1934.136261 * (timeMs - J2000_MS)) / CENTURY_MS) * RAD;
  const [e, i] = [OBLIQUITY, MOON_INCLINATION];
  // 白道对赤道的倾角 I；白道与赤道交点的赤经 ν 及其在白道上的经度 ξ
  const inclination = Math.acos(
    Math.cos(e) * Math.cos(i) - Math.sin(e) * Math.sin(i) * Math.cos(node),
  );
  const nu = Math.asin((Math.sin(i) * Math.sin(node)) / Math.sin(inclination));
  const alongMoon = Math.atan2(
    Math.sin(e) * Math.sin(node),
    Math.cos(e) * Math.sin(i) + Math.sin(e) * Math.cos(i) * Math.cos(node),
  );
  const xi = Math.atan2(Math.sin(node - alongMoon), Math.cos(node - alongMoon));

  const [sin, sin2, half] = [Math.sin(inclination), Math.sin(2 * inclination), inclination / 2];
  const [k1, k2] = [polar(sin2, -nu), polar(sin ** 2, -2 * nu)];
  return {
    steady: [1, 0] as Complex,
    Mm: polar((2 / 3 - sin ** 2) / 0.5021, 0),
    Mf: polar(sin ** 2 / 0.1578, -2 * xi),
    O1: polar((sin * Math.cos(half) ** 2) / 0.38, 2 * xi - nu),
    J1: polar(sin2 / 0.7214, -nu),
    OO1: polar((sin * Math.sin(half) ** 2) / 0.0164, -2 * xi - nu),
    // K1、K2 由月、日两部分相加，太阳的部分不变
    K1: times([Math.sqrt(0.8965), 0], [k1[0] + 0.3347, k1[1]]),
    K2: times([Math.sqrt(19.0444), 0], [k2[0] + 0.0727, k2[1]]),
    M2: polar(Math.cos(half) ** 4 / 0.9154, 2 * xi - 2 * nu),
  };
}

type Nodal = ReturnType<typeof nodalFactors>;

interface Constituent {
  /** T、s、h、p、p1 的倍数 */
  turns: number[];
  phaseDeg?: number;
  nodal: (factors: Nodal) => Complex;
}

const by =
  (id: keyof Nodal): Constituent['nodal'] =>
  (factors) =>
    factors[id];

/** 主要分潮；引数见 Schureman 1958 表 2 */
export const CONSTITUENTS = {
  SA: { turns: [0, 0, 1, 0, 0], nodal: by('steady') },
  SSA: { turns: [0, 0, 2, 0, 0], nodal: by('steady') },
  MM: { turns: [0, 1, 0, -1, 0], nodal: by('Mm') },
  MF: { turns: [0, 2, 0, 0, 0], nodal: by('Mf') },
  '2Q1': { turns: [1, -4, 1, 2, 0], phaseDeg: 90, nodal: by('O1') },
  Q1: { turns: [1, -3, 1, 1, 0], phaseDeg: 90, nodal: by('O1') },
  RHO: { turns: [1, -3, 3, -1, 0], phaseDeg: 90, nodal: by('O1') },
  O1: { turns: [1, -2, 1, 0, 0], phaseDeg: 90, nodal: by('O1') },
  P1: { turns: [1, 0, -1, 0, 0], phaseDeg: 90, nodal: by('steady') },
  K1: { turns: [1, 0, 1, 0, 0], phaseDeg: -90, nodal: by('K1') },
  J1: { turns: [1, 1, 1, -1, 0], phaseDeg: -90, nodal: by('J1') },
  OO1: { turns: [1, 2, 1, 0, 0], phaseDeg: -90, nodal: by('OO1') },
  '2N2': { turns: [2, -4, 2, 2, 0], nodal: by('M2') },
  MU2: { turns: [2, -4, 4, 0, 0], nodal: by('M2') },
  N2: { turns: [2, -3, 2, 1, 0], nodal: by('M2') },
  NU2: { turns: [2, -3, 4, -1, 0], nodal: by('M2') },
  M2: { turns: [2, -2, 2, 0, 0], nodal: by('M2') },
  LAM2: { turns: [2, -1, 0, 1, 0], phaseDeg: 180, nodal: by('M2') },
  L2: { turns: [2, -1, 2, -1, 0], phaseDeg: 180, nodal: by('M2') },
  T2: { turns: [2, 0, -1, 0, 1], nodal: by('steady') },
  S2: { turns: [2, 0, 0, 0, 0], nodal: by('steady') },
  K2: { turns: [2, 0, 2, 0, 0], nodal: by('K2') },
  // 浅水中由上面几个相互作用产生
  '2MK3': {
    turns: [3, -4, 3, 0, 0],
    phaseDeg: 90,
    nodal: (n) => times(times(n.M2, n.M2), conjugate(n.K1)),
  },
  MK3: { turns: [3, -2, 3, 0, 0], phaseDeg: -90, nodal: (n) => times(n.M2, n.K1) },
  MN4: { turns: [4, -5, 4, 1, 0], nodal: (n) => times(n.M2, n.M2) },
  M4: { turns: [4, -4, 4, 0, 0], nodal: (n) => times(n.M2, n.M2) },
  MS4: { turns: [4, -2, 2, 0, 0], nodal: by('M2') },
} satisfies Record<string, Constituent>;

export type ConstituentId = keyof typeof CONSTITUENTS;
const LIST: [ConstituentId, Constituent][] = Object.entries(CONSTITUENTS) as never;

/** 某地的潮汐：各分潮的余弦、正弦系数，米。相位以格林尼治为准 */
export type Tide = Record<ConstituentId, Complex>;

/** 此刻各分潮的 f·cos(V+u) 与 f·sin(V+u)，依次排列 */
function basisAt(timeMs: number) {
  const angles = astronomicalAngles(timeMs);
  const factors = nodalFactors(timeMs);
  return LIST.flatMap(([, { turns, phaseDeg = 0, nodal }]) => {
    const argument = turns.reduce((sum, n, i) => sum + n * angles[i], phaseDeg * RAD);
    return times(polar(1, argument), nodal(factors));
  });
}

/** 潮位，米；相对平均海面 */
export function tideAt(tide: Tide, timeMs: number) {
  const basis = basisAt(timeMs);
  return LIST.reduce(
    (sum, [id], i) => sum + tide[id][0] * basis[2 * i] + tide[id][1] * basis[2 * i + 1],
    0,
  );
}

/** 正定的线性方程组，Cholesky 分解；matrix 逐行排列，只用下三角 */
function solve(matrix: Float64Array, right: Float64Array) {
  const n = right.length;
  const x = right.slice();
  for (let i = 0; i < n; i++)
    for (let j = 0; j <= i; j++) {
      let sum = matrix[i * n + j];
      for (let k = 0; k < j; k++) sum -= matrix[i * n + k] * matrix[j * n + k];
      if (i === j && sum <= 0) throw new Error('观测不足以分辨各分潮');
      matrix[i * n + j] = i === j ? Math.sqrt(sum) : sum / matrix[j * n + j];
    }
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < i; k++) x[i] -= matrix[i * n + k] * x[k];
    x[i] /= matrix[i * n + i];
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let k = i + 1; k < n; k++) x[i] -= matrix[k * n + i] * x[k];
    x[i] /= matrix[i * n + i];
  }
  return x;
}

/**
 * 调和分析：由逐时的海面高度求各分潮，最小二乘。
 * 需要约一年的资料，才能分开 K2 与 S2、P1 与 K1 等相近的分潮。
 */
export function analyseTide(startMs: number, levels: (number | null)[]): Tide {
  const n = 2 * LIST.length + 1;
  const matrix = new Float64Array(n * n);
  const right = new Float64Array(n);
  levels.forEach((level, hour) => {
    if (level === null) return;
    const row = [...basisAt(startMs + hour * HOUR_MS), 1];
    for (let i = 0; i < n; i++) {
      right[i] += row[i] * level;
      for (let j = 0; j <= i; j++) matrix[i * n + j] += row[i] * row[j];
    }
  });
  const solution = solve(matrix, right);
  // 末项为平均海面，与地形的起算面不同，舍去
  return Object.fromEntries(
    LIST.map(([id], i) => [id, [solution[2 * i], solution[2 * i + 1]]]),
  ) as Tide;
}

export interface TideTurn {
  timeMs: number;
  heightM: number;
  high: boolean;
}

const STEP_MS = HOUR_MS / 6;

/** 一段时间内的高潮与低潮 */
export function tideTurns(tide: Tide, fromMs: number, toMs: number): TideTurn[] {
  const turns: TideTurn[] = [];
  const count = Math.ceil((toMs - fromMs) / STEP_MS) + 2;
  const heights = Array.from({ length: count }, (_, i) => tideAt(tide, fromMs + (i - 1) * STEP_MS));
  for (let i = 1; i < count - 1; i++) {
    const [before, here, after] = [heights[i - 1], heights[i], heights[i + 1]];
    if (here > before === after >= here) continue;
    // 过三点的抛物线的顶点
    const bend = before - 2 * here + after;
    const shift = (before - after) / (2 * bend);
    turns.push({
      timeMs: fromMs + (i - 1 + shift) * STEP_MS,
      heightM: here - (bend * shift * shift) / 2,
      high: bend < 0,
    });
  }
  return turns;
}
