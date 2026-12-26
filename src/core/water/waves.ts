import { randomizer } from '../math/random.ts';
import { smoothstep } from '../math/smoothstep.ts';

const GRAVITY = 9.81;
/** 水的表面张力与密度之比，m³/s² */
const SURFACE_TENSION = 7.3e-5;
/** 逐个画出的波的个数，由长到短 */
export const WAVE_COUNT = 48;
/** 最短的波长，米；更短的很快被黏性抹平 */
const SHORTEST_M = 0.02;
/** 湖泊与河流中风吹过水面的典型距离，米 */
const INLAND_FETCH_M = 5_000;
/** 约 0.7 m/s 的风才吹得起波纹，Kahma 与 Donelan 1988；到 2 m/s 时各处都有 */
const CALM_MPS = [0.7, 2] as const;
/** 没有风时海面仍有外来的余波，Cox 与 Munk 1954；知道涌浪的大小时，其中扣除涌浪的部分 */
export const CALM_SEA_VARIANCE = 0.003;

/**
 * 风浪坡度的方差（两个方向合计）。Cox 与 Munk 1954 由日光反射的照片测得 0.003 + 0.00512 W，
 * 其中常数项与当地的风无关，只用于海面，见 CALM_SEA_VARIANCE。
 */
export const slopeVariance = (windMps: number) =>
  0.00512 * windMps * smoothstep(...CALM_MPS, windMps);

/**
 * 充分成长的风浪在谱峰处的波数，1/米；Pierson 与 Moskowitz 1964。
 * 其谱 ∝ ω⁻⁵ exp(−0.74 (g/ωU₁₉)⁴) 的极大值在 ω = 0.877 g/U₁₉，U₁₉ = 1.026 U₁₀，即 0.855 g/U₁₀
 */
const peakWavenumber = (windMps: number) => (0.855 / Math.max(1, windMps)) ** 2 * GRAVITY;

/** 受风区长度限制的内陆水面上最长的波；JONSWAP，Hasselmann 等 1973，ω = 22 (g²/UF)^⅓ */
export function inlandWavenumber(windMps: number) {
  const omega = 22 * (GRAVITY ** 2 / (Math.max(1, windMps) * INLAND_FETCH_M)) ** (1 / 3);
  return Math.max(peakWavenumber(windMps), omega ** 2 / GRAVITY);
}

export interface Wave {
  /** 波矢量，弧度/米，东、北 */
  k: [east: number, north: number];
  /** 坡度的振幅 */
  slope: number;
  /** 角频率，弧度/秒 */
  omega: number;
  phase: number;
}

/**
 * 一组代表风浪的正弦波，由长到短。
 * 饱和的风浪在波长每加倍一档中的坡度方差相同（Phillips 1958，能谱 ∝ k⁻⁴），
 * 因此按波长的对数均匀取样、坡度相等，合计为 slopeVariance。toward 为风吹向的方位角。
 */
export function createWaves(windMps: number, toward: number): Wave[] {
  const random = randomizer(1);
  const [longest, shortest] = [peakWavenumber(windMps), (2 * Math.PI) / SHORTEST_M];
  const slope = Math.sqrt((2 * slopeVariance(windMps)) / WAVE_COUNT);
  return Array.from({ length: WAVE_COUNT }, (_, i) => {
    const octave = (i + random()) / WAVE_COUNT;
    const wavenumber = longest * (shortest / longest) ** octave;
    // 长波大致顺风，短波更分散；黄金分割的倍数使相邻的波方向错开
    const across = 2 * ((i * 0.618034 + 0.5) % 1) - 1;
    const direction = toward + across * (0.7 + 0.9 * octave);
    return {
      k: [wavenumber * Math.sin(direction), wavenumber * Math.cos(direction)],
      slope,
      omega: Math.sqrt(GRAVITY * wavenumber + SURFACE_TENSION * wavenumber ** 3),
      phase: 2 * Math.PI * random(),
    };
  });
}

/** 深水中的一个波，波长不受水深影响：ω² = gk */
export function deepWaterWave(omega: number, direction: number, phase: number) {
  const wavenumber = omega ** 2 / GRAVITY;
  const k: Wave['k'] = [wavenumber * Math.sin(direction), wavenumber * Math.cos(direction)];
  return { k, omega, phase };
}

/** 一组波的坡度方差，两个方向合计 */
export const varianceOf = (waves: Wave[]) =>
  waves.reduce((sum, { slope }) => sum + slope ** 2 / 2, 0);

/** 曝光期间波纹移过画面，剩下的起伏；快门越长越平滑 */
export const steadyShare = ({ omega }: Wave, shutterS: number) => {
  const turn = (omega * shutterS) / 2;
  return turn < 1e-3 ? 1 : Math.abs(Math.sin(turn)) / turn;
};
