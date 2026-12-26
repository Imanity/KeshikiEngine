/** 计算 1 瑞利的 Hα 在各类相机与肉眼中等效的亮度，即 src/core/photometry/h-alpha.ts 中的常数。 */
import { luminanceOf } from '../src/core/photometry/units.ts';
import {
  LUMINOUS_EFFICACY,
  loadCameras,
  rayleigh,
  response,
  typical,
  white,
} from './line-response.ts';

/** 窄带滤镜的带宽，nm；7 nm 是常见规格 */
const FILTER_WIDTH = 7;
const H_ALPHA = 656.28;
/** 656.28 nm 处的明视觉函数，由 5 nm 的表插值 */
const LUMINOSITY_H_ALPHA = 0.0763;

const print = (label: string, values: number[]) =>
  console.log(`${label.padEnd(12)}${values.map((v) => (v * 1e8).toFixed(2)).join('，')}（×10⁻⁸）`);

const cameras = await loadCameras();
const responsesOf = (group: number[][][]) =>
  group.map((curves) => curves.map((curve) => response(curve, H_ALPHA)));
const stock = responsesOf(cameras.stock);
const red = stock.map(([r]) => r).sort((a, b) => a - b);
const modified = typical(responsesOf(cameras.modified));

console.log('1 瑞利的 Hα 等效的亮度，线性 RGB，cd/m²');
print(`普通相机（${stock.length} 台）`, typical(stock));
print('  红通道范围', [red[0], red[red.length - 1]]);
print('改机', modified);
// 窄带照片代替红通道，并使天空背景与原来同亮：等效于红通道只有滤镜那么宽
print('窄带合成', [rayleigh(H_ALPHA) / (FILTER_WIDTH * white(H_ALPHA)), modified[1], modified[2]]);
// 谱线色超出 sRGB 的范围，取亮度相同的纯红
print('肉眼', [
  (LUMINOUS_EFFICACY * rayleigh(H_ALPHA) * LUMINOSITY_H_ALPHA) / luminanceOf([1, 0, 0]),
  0,
  0,
]);
