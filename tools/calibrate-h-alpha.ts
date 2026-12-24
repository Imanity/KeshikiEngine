/**
 * 计算 1 瑞利的 Hα 在各类相机与肉眼中等效的亮度，即 src/core/photometry/h-alpha.ts 中的常数。
 * 「等效」指某通道对它的响应，与对这一亮度的 6500 K 白光相同。
 *
 * 相机响应取自 Jiang 等 2013（WACV，doi:10.1109/WACV.2013.6475015）实测的 28 台相机。
 */
import { luminanceOf } from '../src/core/photometry/units.ts';
import { fetchCached } from './fetch-cached.ts';

const DATABASE = 'https://www.gujinwei.org/research/camspec/camspec_database.txt';
/** 没有红外截止滤镜的工业相机，代表改机后的响应 */
const FULL_SPECTRUM = /^Point Grey/;
/** 响应曲线的采样，nm */
const [START, STEP] = [400, 10];
/** 窄带滤镜的带宽，nm；7 nm 是常见规格 */
const FILTER_WIDTH = 7;

const H_ALPHA = 656.28;
/** CIE 1931 明视觉函数，400–720 nm */
const LUMINOSITY = [
  0.0004, 0.0012, 0.004, 0.0116, 0.023, 0.038, 0.06, 0.09098, 0.13902, 0.20802, 0.323, 0.503, 0.71,
  0.862, 0.954, 0.99495, 0.995, 0.952, 0.87, 0.757, 0.631, 0.503, 0.381, 0.265, 0.175, 0.107, 0.061,
  0.032, 0.017, 0.00821, 0.004102, 0.002091, 0.001047,
];
/** 656.28 nm 处的明视觉函数，由 5 nm 的表插值 */
const LUMINOSITY_H_ALPHA = 0.0763;
/** 明视觉的最大光效，lm/W */
const LUMINOUS_EFFICACY = 683;

/** 1 瑞利的 Hα，W·m⁻²·sr⁻¹；1 瑞利即 10⁶/4π 个光子每平方厘米每秒每球面度 */
const RAYLEIGH = ((1e10 / (4 * Math.PI)) * 6.62607015e-34 * 299792458) / (H_ALPHA * 1e-9);

const planck = (nm: number) => 1e14 / (nm ** 5 * Math.expm1(1.43878e7 / (nm * 6500)));
const wavelengths = LUMINOSITY.map((_, i) => START + STEP * i);
const integrate = (f: (nm: number, i: number) => number) =>
  wavelengths.reduce((sum, nm, i) => sum + f(nm, i) * STEP, 0);
const whiteLuminance = LUMINOUS_EFFICACY * integrate((nm, i) => planck(nm) * LUMINOSITY[i]);
/** 亮度为 1 cd/m² 的白光，W·m⁻²·sr⁻¹·nm⁻¹ */
const white = (nm: number) => planck(nm) / whiteLuminance;

function response(curve: number[]) {
  const position = (H_ALPHA - START) / STEP;
  const i = Math.floor(position);
  const sensitivity = curve[i] + (curve[i + 1] - curve[i]) * (position - i);
  return (RAYLEIGH * sensitivity) / integrate((nm, j) => curve[j] * white(nm));
}

function median(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = (sorted.length - 1) / 2;
  return (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2;
}
const print = (label: string, values: number[]) =>
  console.log(`${label.padEnd(12)}${values.map((v) => (v * 1e8).toFixed(2)).join('，')}（×10⁻⁸）`);

const database = await fetchCached(DATABASE, 'camspec_database.txt');
if (!database) throw new Error('相机响应数据不存在');
const lines = database.toString('utf8').split(/\r?\n/).filter(Boolean);
const cameras = Array.from({ length: lines.length / 4 }, (_, i) => {
  const [name, ...rows] = lines.slice(i * 4, i * 4 + 4);
  return {
    name: name.trim(),
    rgb: rows.map((row) => response(row.trim().split(/\s+/).map(Number))),
  };
});

const typical = (group: typeof cameras) =>
  [0, 1, 2].map((c) => median(group.map(({ rgb }) => rgb[c])));
const stock = cameras.filter(({ name }) => !FULL_SPECTRUM.test(name));
const red = stock.map(({ rgb }) => rgb[0]).sort((a, b) => a - b);
const modified = typical(cameras.filter(({ name }) => FULL_SPECTRUM.test(name)));

console.log('1 瑞利的 Hα 等效的亮度，线性 RGB，cd/m²');
print(`普通相机（${stock.length} 台）`, typical(stock));
print('  红通道范围', [red[0], red[red.length - 1]]);
print('改机', modified);
// 窄带照片代替红通道，并使天空背景与原来同亮：等效于红通道只有滤镜那么宽
print('窄带合成', [RAYLEIGH / (FILTER_WIDTH * white(H_ALPHA)), modified[1], modified[2]]);
// 谱线色超出 sRGB 的范围，取亮度相同的纯红
print('肉眼', [(LUMINOUS_EFFICACY * RAYLEIGH * LUMINOSITY_H_ALPHA) / luminanceOf([1, 0, 0]), 0, 0]);
