import type { EarthShadow } from '../astro/eclipse.ts';
import type { Vec3 } from '../math/vec3.ts';
import { tintOf } from './units.ts';

/**
 * 地影各处的光减弱的星等，R、V、B 波段，自半影外缘到影轴等分为 49 段：
 * Mallama 2022（arXiv:2112.08966）表 B.1，计入折射、消光与聚焦，设大气无云、无臭氧、无火山灰。
 * 火山大爆发之后，本影会比这暗得多。
 */
const MAGNITUDES_LOST: Vec3[] = [
  [0, 0, 0],
  [0.03, 0.02, 0.02],
  [0.07, 0.06, 0.06],
  [0.12, 0.11, 0.11],
  [0.18, 0.17, 0.17],
  [0.24, 0.24, 0.24],
  [0.32, 0.32, 0.32],
  [0.41, 0.41, 0.41],
  [0.51, 0.51, 0.51],
  [0.63, 0.63, 0.63],
  [0.75, 0.76, 0.76],
  [0.9, 0.91, 0.92],
  [1.06, 1.08, 1.09],
  [1.26, 1.28, 1.3],
  [1.49, 1.51, 1.54],
  [1.77, 1.8, 1.83],
  [2.1, 2.14, 2.19],
  [2.53, 2.58, 2.64],
  [3.08, 3.15, 3.24],
  [3.91, 4.02, 4.15],
  [5.5, 5.76, 6.04],
  [6.28, 6.76, 7.32],
  [6.68, 7.31, 8.07],
  [7.01, 7.78, 8.74],
  [7.3, 8.22, 9.39],
  [7.57, 8.65, 10.04],
  [7.83, 9.07, 10.71],
  [8.08, 9.47, 11.35],
  [8.31, 9.86, 11.97],
  [8.52, 10.23, 12.58],
  [8.74, 10.59, 13.17],
  [8.94, 10.94, 13.76],
  [9.13, 11.29, 14.33],
  [9.32, 11.63, 14.9],
  [9.5, 11.96, 15.46],
  [9.68, 12.28, 16.02],
  [9.85, 12.6, 16.57],
  [10, 12.91, 17.11],
  [10.15, 13.22, 17.65],
  [10.29, 13.52, 18.19],
  [10.42, 13.8, 18.72],
  [10.53, 14.08, 19.24],
  [10.64, 14.34, 19.74],
  [10.73, 14.58, 20.23],
  [10.81, 14.8, 20.68],
  [10.88, 15, 21.12],
  [10.94, 15.17, 21.52],
  [10.98, 15.3, 21.86],
  [11.01, 15.39, 22.11],
  [11.02, 15.44, 22.24],
];

/**
 * 表中亮度变化最陡处，在几何本影之外 211 km（表所设的半影外缘距影轴 8124 km）。
 * 肉眼所见的本影边缘就在这里，因此让它与求食分所用的本影边缘重合。
 */
const EDGE = 0.402;

/** 影中各处剩余的光取自然对数，线性 RGB：亮度取 V 波段，颜色由三个波段之比得出 */
export const SHADOW_LOG_LIGHT = MAGNITUDES_LOST.map((lost) => {
  const [red, green, blue] = lost.map((magnitude) => 10 ** (-0.4 * magnitude));
  return tintOf([red, green, blue]).map((channel) => Math.log(channel * green)) as Vec3;
});

/** 到影轴的距离 → 在表中的位置，0 为半影外缘，1 为影轴。与 shaders/moon.frag.glsl 一致 */
function shadowPosition(distance: number, { umbra, penumbra }: EarthShadow) {
  return distance > umbra
    ? (EDGE * Math.max(0, penumbra - distance)) / (penumbra - umbra)
    : EDGE + ((1 - EDGE) * (umbra - distance)) / umbra;
}
export const SHADOW_EDGE = EDGE;

/** 影中某处剩余的光与未食时之比，V 波段 */
export function lightInShadow(distance: number, shadow: EarthShadow) {
  const last = MAGNITUDES_LOST.length - 1;
  const position = shadowPosition(distance, shadow) * last;
  const index = Math.min(last - 1, Math.floor(position));
  const share = position - index;
  const lost = (1 - share) * MAGNITUDES_LOST[index][1] + share * MAGNITUDES_LOST[index + 1][1];
  return 10 ** (-0.4 * lost);
}
