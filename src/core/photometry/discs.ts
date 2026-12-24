import type { Vec3 } from '../math/vec3.ts';
import { magnitudeToIlluminance } from './units.ts';

/**
 * 日面临边昏暗的幂指数：亮度与入射余弦的这一次幂成正比。
 * Hestroffer & Magnan 1998：−0.023 + 0.292/λ，λ 取 0.61、0.54、0.45 µm。
 */
export const LIMB_DARKENING: Vec3 = [0.456, 0.518, 0.626];

/**
 * 日冕的亮度，以日面中心的 10⁻⁶ 为单位；各项为系数与到日心距离（日面半径）的负幂次。
 * Baumbach 1937，由 1905–1929 年十次日全食得到的平均值；真实的日冕有射线状的结构，且随太阳活动而变。
 */
export const CORONA: [coefficient: number, power: number][] = [
  [0.0532, 2.5],
  [1.425, 7],
  [2.565, 17],
];

/** 日冕自日面边缘到 radius（日面半径）之间的平均亮度，与日面平均亮度之比 */
export const coronaWithin = (radius: number) =>
  // 日面中心与平均亮度之比为 (α + 2) / 2，α 为临边昏暗的幂指数
  (1e-6 *
    (LIMB_DARKENING[1] + 2) *
    CORONA.reduce((sum, [c, power]) => sum + (c * (1 - radius ** (2 - power))) / (power - 2), 0)) /
  (radius ** 2 - 1);

/**
 * 月球这类粗糙表面的相位函数，Lommel–Seeliger 定律：
 * 相位角 phase 下，圆面总亮度与满相之比。
 */
export function lommelSeeligerPhase(phase: number) {
  if (phase < 1e-4) return 1;
  const half = phase / 2;
  return 1 - Math.sin(half) * Math.tan(half) * Math.log(1 / Math.tan(phase / 4));
}

/** 均匀漫反射球的相位函数，Lambert 定律；用于有云层的行星 */
export const lambertPhase = (phase: number) =>
  (Math.sin(phase) + (Math.PI - phase) * Math.cos(phase)) / Math.PI;

/** 相位接近新月时总亮度趋近 0，限制下限以免相除后发散 */
const SMALLEST_PHASE = 1e-4;

/** 总星等 → 满相时整个圆面的平均亮度，cd/m² */
export const fullDiscLuminance = (magnitude: number, angularRadius: number, phase: number) =>
  magnitudeToIlluminance(magnitude) /
  (Math.PI * angularRadius ** 2 * Math.max(SMALLEST_PHASE, phase));

const SUN_ILLUMINANCE = magnitudeToIlluminance(-26.74);
/** 地球的几何反照率，Mallama 等 2017 */
// biome-ignore lint/suspicious/noApproximativeNumericConstant: 与 lg e 只是数值巧合
const EARTH_ALBEDO = 0.434;
/** 月球的几何反照率，Allen 天体物理量 */
const MOON_ALBEDO = 0.12;
const EARTH_RADIUS_IN_MOON_DISTANCE = 6371 / 384_400;

/**
 * 地照：地球反射的阳光照亮月球夜面，cd/m²。
 * moonPhase 为月球的相位角；从月球看，地球的相位恰好互补，新月时为「满地」。
 */
export const earthshineLuminance = (moonPhase: number) =>
  (SUN_ILLUMINANCE *
    EARTH_ALBEDO *
    EARTH_RADIUS_IN_MOON_DISTANCE ** 2 *
    lambertPhase(Math.PI - moonPhase) *
    MOON_ALBEDO) /
  Math.PI;
