import type { Vec3 } from '../math/vec3.ts';
import { magnitudeToIlluminance } from './units.ts';

/** B−V 色指数 → 色温（K），Ballesteros 2012。 */
export const colorIndexToTemperature = (bv: number) =>
  4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));

/** 黑体色温 → 线性 sRGB，亮度归一为 1。普朗克轨迹采用 Kim 等 2002 的三次拟合。 */
export function temperatureToLinearRgb(kelvin: number): Vec3 {
  const t = Math.min(25_000, Math.max(1_667, kelvin));
  const u = 1000 / t;
  const x =
    t <= 4000
      ? -0.2661239 * u ** 3 - 0.234358 * u ** 2 + 0.8776956 * u + 0.17991
      : -3.0258469 * u ** 3 + 2.1070379 * u ** 2 + 0.2226347 * u + 0.24039;
  const y =
    t <= 2222
      ? -1.1063814 * x ** 3 - 1.3481102 * x ** 2 + 2.18555832 * x - 0.20219683
      : t <= 4000
        ? -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867
        : 3.081758 * x ** 3 - 5.8733867 * x ** 2 + 3.75112997 * x - 0.37001483;
  const X = x / y;
  const Z = (1 - x - y) / y;
  return [
    Math.max(0, 3.2404542 * X - 1.5371385 - 0.4985314 * Z),
    Math.max(0, -0.969266 * X + 1.8760108 + 0.041556 * Z),
    Math.max(0, 0.0556434 * X - 0.2040259 + 1.0572252 * Z),
  ];
}

/** 恒星的线性 RGB 照度，lx */
export function starIlluminance(magnitude: number, bv: number) {
  const illuminance = magnitudeToIlluminance(magnitude);
  return temperatureToLinearRgb(colorIndexToTemperature(bv)).map((c) => c * illuminance) as Vec3;
}
