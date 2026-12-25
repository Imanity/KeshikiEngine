import { randomizer } from '../math/random.ts';

/** 云的形状贴图边长，横竖都首尾相接 */
export const NOISE_SIZE = 512;

/** 与像素坐标（0–1）对应的一种图案 */
type Pattern = (u: number, v: number) => number;

const randomGrid = (size: number, seed: number) =>
  Float32Array.from({ length: size }, randomizer(seed));
const wrap = (value: number, period: number) => ((value % period) + period) % period;
const ease = (t: number) => t * t * (3 - 2 * t);

/** 周期性值噪声，0–1；横竖各有 across、down 格 */
function valueNoise(across: number, down: number, seed: number): Pattern {
  const grid = randomGrid(across * down, seed);
  return (u, v) => {
    const [x, y] = [wrap(u, 1) * across, wrap(v, 1) * down];
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = ease(x - x0);
    const x1 = (x0 + 1) % across;
    const [near, far] = [y0 * across, ((y0 + 1) % down) * across];
    const low = grid[near + x0] + fx * (grid[near + x1] - grid[near + x0]);
    const high = grid[far + x0] + fx * (grid[far + x1] - grid[far + x0]);
    return low + ease(y - y0) * (high - low);
  };
}

/** 逐级加细叠加 */
export function fractal(across: number, down: number, octaves: number, seed: number): Pattern {
  const layers = Array.from({ length: octaves }, (_, i) =>
    valueNoise(across * 2 ** i, down * 2 ** i, seed + i),
  );
  const total = 2 - 2 ** (1 - octaves);
  return (u, v) => layers.reduce((sum, layer, i) => sum + layer(u, v) / 2 ** i, 0) / total;
}

/** 细胞状：核心处为 1，向边缘变暗 */
export function cellular(cells: number, seed: number): Pattern {
  const [offsetX, offsetY] = [randomGrid(cells ** 2, seed), randomGrid(cells ** 2, seed + 1)];
  return (u, v) => {
    const [x, y] = [u * cells, v * cells];
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    let nearest = 4;
    for (let j = y0 - 1; j <= y0 + 1; j++)
      for (let i = x0 - 1; i <= x0 + 1; i++) {
        const at = wrap(j, cells) * cells + wrap(i, cells);
        const [dx, dy] = [i + offsetX[at] - x, j + offsetY[at] - y];
        nearest = Math.min(nearest, dx * dx + dy * dy);
      }
    return 1 - Math.sqrt(nearest);
  };
}

/** 低云成团，中云为细胞状的小块，高云拉成弯曲的长丝 */
function createPatterns(): Pattern[] {
  const [clumps, tufts] = [fractal(5, 5, 7, 1), cellular(11, 20)];
  const [patches, cells, grain] = [fractal(4, 4, 4, 40), cellular(30, 60), fractal(40, 40, 4, 70)];
  const [bend, wisps, veil] = [fractal(3, 3, 3, 80), fractal(3, 14, 5, 90), fractal(3, 3, 5, 100)];
  // 扭曲细胞的边界，否则看上去像一堆气泡
  const [warpX, warpY] = [fractal(18, 18, 4, 110), fractal(18, 18, 4, 120)];
  return [
    (u, v) => {
      const [x, y] = [u + 0.1 * warpX(u, v), v + 0.1 * warpY(u, v)];
      return 0.85 * clumps(u, v) + 0.15 * tufts(x, y);
    },
    (u, v) => {
      const [x, y] = [u + 0.05 * warpX(u, v), v + 0.05 * warpY(u, v)];
      return 0.62 * patches(u, v) + 0.2 * cells(x, y) + 0.18 * grain(u, v);
    },
    (u, v) => {
      const shift = 0.25 * bend(u, v);
      return 0.5 * wisps(u + shift, v + shift) + 0.5 * veil(u, v);
    },
  ];
}

const BINS = 65_536;

/** 按大小次序换成均匀分布：高于 1 − c 的部分恰占面积的 c，云量因此准确。 */
export function equalize(values: Float32Array) {
  const bin = (value: number) => Math.min(BINS - 1, Math.max(0, Math.floor(value * BINS)));
  const below = new Uint32Array(BINS);
  for (const value of values) below[bin(value)]++;
  for (let i = 1; i < BINS; i++) below[i] += below[i - 1];
  return Uint8Array.from(values, (value) => (below[bin(value)] / values.length) * 255);
}

/** 三层云的形状，依次存于红、绿、蓝通道；值在 0–255 间均匀分布，越大云越厚。 */
export function createCloudNoise() {
  const pixels = new Uint8Array(NOISE_SIZE ** 2 * 4).fill(255);
  createPatterns().forEach((pattern, channel) => {
    const values = new Float32Array(NOISE_SIZE ** 2);
    for (let y = 0; y < NOISE_SIZE; y++)
      for (let x = 0; x < NOISE_SIZE; x++)
        values[y * NOISE_SIZE + x] = pattern(x / NOISE_SIZE, y / NOISE_SIZE);
    equalize(values).forEach((value, i) => {
      pixels[i * 4 + channel] = value;
    });
  });
  return pixels;
}
