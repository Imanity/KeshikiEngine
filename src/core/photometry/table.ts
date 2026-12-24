import type { Vec3 } from '../math/vec3.ts';

/** 二维查找表，每格四个浮点数，可以直接作为纹理上传；用不到的通道为 0 */
export interface Table {
  width: number;
  height: number;
  data: Float32Array<ArrayBuffer>;
}

/** 逐格计算；u、v 为 0–1，首末两格恰好对应 0 和 1。 */
export function buildTable(
  width: number,
  height: number,
  cell: (u: number, v: number) => readonly number[],
): Table {
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      data.set(cell(x / (width - 1), y / (height - 1)), (y * width + x) * 4);
  return { width, height, data };
}

/** 双线性插值，与着色器中的 sampleTable 一致。 */
export function sampleAll({ width, height, data }: Table, u: number, v: number) {
  const x = Math.min(1, Math.max(0, u)) * (width - 1);
  const y = Math.min(1, Math.max(0, v)) * (height - 1);
  const [x0, y0] = [Math.min(width - 2, Math.floor(x)), Math.min(height - 2, Math.floor(y))];
  const [fx, fy] = [x - x0, y - y0];
  const [low, high] = [(y0 * width + x0) * 4, ((y0 + 1) * width + x0) * 4];
  const channel = (c: number) =>
    (1 - fy) * ((1 - fx) * data[low + c] + fx * data[low + 4 + c]) +
    fy * ((1 - fx) * data[high + c] + fx * data[high + 4 + c]);
  return [channel(0), channel(1), channel(2), channel(3)] as const;
}

/** 只取前三个通道。 */
export const sample = (table: Table, u: number, v: number): Vec3 => {
  const [r, g, b] = sampleAll(table, u, v);
  return [r, g, b];
};
