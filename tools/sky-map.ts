import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import jpeg from 'jpeg-js';
import type { Vec3 } from '../src/core/math/vec3.ts';
import { decodeLuminance, encodeLuminance, SKY_MAP } from '../src/core/photometry/luminance-map.ts';

const fileOf = (name: string) => join(import.meta.dirname, '../public/data', name);

/** 写入经纬度展开的全天贴图：首行为北天极，赤经 0h 居中，向左增大。读取见 shaders/sky-map.glsl */
export async function saveSkyMap(
  name: string,
  width: number,
  /** 各通道的数值，超出 0–1 的部分截去 */
  valueAt: (x: number, y: number) => Vec3,
) {
  const height = width / 2;
  const pixels = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      valueAt(x, y).forEach((value, c) => {
        pixels[(y * width + x) * 4 + c] = Math.round(255 * Math.min(1, Math.max(0, value)));
      });
  const { data } = jpeg.encode({ data: pixels, width, height }, 80);
  await writeFile(fileOf(name), data);
  console.log(`${name} ${width}×${height}，${(data.length / 1e6).toFixed(2)} MB`);
}

/** 亮度（cd/m²）→ 贴图数值 */
export const encodeColor = (luminance: Vec3) =>
  luminance.map((value) => encodeLuminance(value)) as Vec3;

/** 像素中心的赤经、赤纬，弧度 */
export const skyMapDirection = (x: number, y: number, width: number) => ({
  ra: (0.5 - (x + 0.5) / width) * 2 * Math.PI,
  dec: (0.5 - (y + 0.5) / (width / 2)) * Math.PI,
});

/** 读回贴图，返回按赤经、赤纬取最近像素的函数，单位由编码决定 */
export async function loadSkyMap(name: string, encoding = SKY_MAP) {
  const { data, width, height } = jpeg.decode(await readFile(fileOf(name)), {
    useTArray: true,
    maxMemoryUsageInMB: 1024,
  });
  return (ra: number, dec: number) => {
    const x = Math.floor((((0.5 - ra / (2 * Math.PI)) % 1) + 1) * width) % width;
    const y = Math.min(height - 1, Math.floor((0.5 - dec / Math.PI) * height));
    const at = (y * width + x) * 4;
    return [0, 1, 2].map((c) => decodeLuminance(data[at + c] / 255, encoding)) as Vec3;
  };
}
