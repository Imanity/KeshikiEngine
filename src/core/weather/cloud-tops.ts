import { cellular, equalize, fractal } from './cloud-noise.ts';

/**
 * 云顶高低的图案，0–255 均匀分布，横竖都首尾相接；size 为边长，像素。
 * 层积云由一个个对流单体拼成：每个单体中间隆起，彼此以狭窄的沟分开。形状是示意。
 */
export function createCloudTops(size: number) {
  const [bulges, knobs, swell] = [cellular(9, 200), cellular(21, 210), fractal(4, 4, 5, 220)];
  const [warpX, warpY] = [fractal(8, 8, 4, 230), fractal(8, 8, 4, 240)];
  const values = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const [u, v] = [x / size, y / size];
      // 扭曲单体的边界，否则看上去像一堆气泡
      const [s, t] = [u + 0.09 * warpX(u, v), v + 0.09 * warpY(u, v)];
      values[y * size + x] = 0.45 * swell(u, v) + 0.38 * bulges(s, t) + 0.17 * knobs(s, t);
    }
  return equalize(values);
}
