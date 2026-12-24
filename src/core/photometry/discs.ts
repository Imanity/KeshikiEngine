import { magnitudeToIlluminance } from './units.ts';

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
