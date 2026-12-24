import { randomizer } from '../math/random.ts';

/** 细节贴图的边长，横竖都首尾相接 */
export const DETAIL_SIZE = 256;
const N = DETAIL_SIZE;
/** 波数的范围：最长的波约为边长的三分之一，最短的约 3 个像素 */
const [LOWEST, HIGHEST] = [3, 90];

/** 复数序列：实部与虚部交替 */
type Spectrum = Float64Array;

/** 原地作一维逆傅里叶变换（基 2），start 与 stride 以复数计 */
function transformLine(values: Spectrum, start: number, stride: number) {
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i >= j) continue;
    for (const part of [0, 1]) {
      const [a, b] = [(start + i * stride) * 2 + part, (start + j * stride) * 2 + part];
      [values[a], values[b]] = [values[b], values[a]];
    }
  }
  for (let span = 2; span <= N; span *= 2)
    for (let k = 0; k < span / 2; k++) {
      const [cos, sin] = [Math.cos((2 * Math.PI * k) / span), Math.sin((2 * Math.PI * k) / span)];
      for (let i = k; i < N; i += span) {
        const [a, b] = [(start + i * stride) * 2, (start + (i + span / 2) * stride) * 2];
        const re = values[b] * cos - values[b + 1] * sin;
        const im = values[b] * sin + values[b + 1] * cos;
        values[b] = values[a] - re;
        values[b + 1] = values[a + 1] - im;
        values[a] += re;
        values[a + 1] += im;
      }
    }
}

/** 随机相位的波叠加而成的图案；weigh 给出各个波的复振幅 */
function synthesize(seed: number, weigh: (kx: number, ky: number) => [re: number, im: number]) {
  const random = randomizer(seed);
  const values: Spectrum = new Float64Array(N * N * 2);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const phase = 2 * Math.PI * random();
      const [kx, ky] = [x < N / 2 ? x : x - N, y < N / 2 ? y : y - N];
      const k = Math.hypot(kx, ky);
      if (k < LOWEST || k > HIGHEST) continue;
      const [re, im] = weigh(kx, ky);
      const i = (y * N + x) * 2;
      values[i] = re * Math.cos(phase) - im * Math.sin(phase);
      values[i + 1] = re * Math.sin(phase) + im * Math.cos(phase);
    }
  for (let i = 0; i < N; i++) transformLine(values, i * N, 1);
  for (let i = 0; i < N; i++) transformLine(values, i, N);
  return encode(Float64Array.from({ length: N * N }, (_, i) => values[i * 2]));
}

/** 以均方根归一，三倍均方根对应编码的上下限 */
function encode(values: Float64Array) {
  const rms = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);
  return Uint8Array.from(values, (value) =>
    Math.min(255, Math.max(0, Math.round(127.5 * (1 + value / (3 * rms))))),
  );
}

/**
 * 地表的细小起伏：红、绿为向东、向北的坡度，蓝为深浅。
 * 每一倍频程内，起伏的高度与波长成正比，因此各种尺度上的陡峭程度相同，与自然地表相仿。
 */
export function createSurfaceNoise() {
  const slope = (component: 0 | 1) =>
    synthesize(200, (...k) => [0, k[component] / Math.hypot(...k) ** 2]);
  const channels = [
    slope(0),
    slope(1),
    synthesize(300, (kx, ky) => [Math.hypot(kx, ky) ** -1.3, 0]),
  ];
  const pixels = new Uint8Array(N * N * 4).fill(255);
  channels.forEach((channel, c) => {
    channel.forEach((value, i) => {
      pixels[i * 4 + c] = value;
    });
  });
  return pixels;
}
