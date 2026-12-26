/**
 * 由相机的实测响应，计算 1 瑞利的谱线在照片里等效的亮度。
 * 「等效」指某通道对它的响应，与对这一亮度的 6500 K 白光相同。
 *
 * 相机响应取自 Jiang 等 2013（WACV，doi:10.1109/WACV.2013.6475015）实测的 28 台相机。
 */
import { fetchCached } from './fetch-cached.ts';

const DATABASE = 'https://www.gujinwei.org/research/camspec/camspec_database.txt';
/** 没有红外截止滤镜的工业相机，代表改机后的响应 */
const FULL_SPECTRUM = /^Point Grey/;
/** 响应曲线的采样，nm */
const [START, STEP] = [400, 10];
/** CIE 1931 明视觉函数，400–720 nm */
const LUMINOSITY = [
  0.0004, 0.0012, 0.004, 0.0116, 0.023, 0.038, 0.06, 0.09098, 0.13902, 0.20802, 0.323, 0.503, 0.71,
  0.862, 0.954, 0.99495, 0.995, 0.952, 0.87, 0.757, 0.631, 0.503, 0.381, 0.265, 0.175, 0.107, 0.061,
  0.032, 0.017, 0.00821, 0.004102, 0.002091, 0.001047,
];
/** 明视觉的最大光效，lm/W */
export const LUMINOUS_EFFICACY = 683;

/** 1 瑞利，W·m⁻²·sr⁻¹；即 10⁶/4π 个光子每平方厘米每秒每球面度 */
export const rayleigh = (nm: number) =>
  ((1e10 / (4 * Math.PI)) * 6.62607015e-34 * 299792458) / (nm * 1e-9);

const planck = (nm: number) => 1e14 / (nm ** 5 * Math.expm1(1.43878e7 / (nm * 6500)));
const wavelengths = LUMINOSITY.map((_, i) => START + STEP * i);
export const integrate = (f: (nm: number, i: number) => number) =>
  wavelengths.reduce((sum, nm, i) => sum + f(nm, i) * STEP, 0);
const whiteLuminance = LUMINOUS_EFFICACY * integrate((nm, i) => planck(nm) * LUMINOSITY[i]);
/** 亮度为 1 cd/m² 的白光，W·m⁻²·sr⁻¹·nm⁻¹ */
export const white = (nm: number) => planck(nm) / whiteLuminance;

/** 1 瑞利在某一通道中等效的亮度，cd/m²；测量范围以外视为没有响应 */
export function response(curve: number[], nm: number) {
  const position = (nm - START) / STEP;
  const i = Math.floor(position);
  if (i < 0 || i + 1 >= curve.length) return 0;
  const sensitivity = curve[i] + (curve[i + 1] - curve[i]) * (position - i);
  return (rayleigh(nm) * sensitivity) / integrate((each, j) => curve[j] * white(each));
}

function median(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = (sorted.length - 1) / 2;
  return (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2;
}

/** 各台相机的数值，逐通道取中位数 */
export const typical = (group: number[][]) =>
  [0, 1, 2].map((channel) => median(group.map((rgb) => rgb[channel])));

/** 各台相机的三条响应曲线：普通相机与改机 */
export async function loadCameras() {
  const database = await fetchCached(DATABASE, 'camspec_database.txt');
  if (!database) throw new Error('相机响应数据不存在');
  const lines = database.toString('utf8').split(/\r?\n/).filter(Boolean);
  const cameras = Array.from({ length: lines.length / 4 }, (_, i) => {
    const [name, ...rows] = lines.slice(i * 4, i * 4 + 4);
    return { name: name.trim(), curves: rows.map((row) => row.trim().split(/\s+/).map(Number)) };
  });
  const curvesOf = (isModified: boolean) =>
    cameras
      .filter(({ name }) => FULL_SPECTRUM.test(name) === isModified)
      .map(({ curves }) => curves);
  return { stock: curvesOf(false), modified: curvesOf(true) };
}
