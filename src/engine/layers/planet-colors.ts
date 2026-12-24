import type { BodyId } from '../../core/astro/ephemeris.ts';
import type { Vec3 } from '../../core/math/vec3.ts';
import {
  colorIndexToTemperature,
  temperatureToLinearRgb,
} from '../../core/photometry/star-color.ts';

/** B−V 色指数，由 Mallama 等 2017（arXiv:1609.05048）表 3 的参考星等相减得到 */
const COLOR_INDEX = {
  Mercury: 0.97,
  Venus: 0.7,
  Mars: 1.36,
  Jupiter: 0.86,
  Saturn: 1.07,
  Uranus: 0.5,
  Neptune: 0.39,
} satisfies Partial<Record<BodyId, number>>;

export type PlanetId = keyof typeof COLOR_INDEX;
export const PLANET_IDS = Object.keys(COLOR_INDEX) as PlanetId[];

/** 线性 RGB，亮度归一为 1 */
export const PLANET_COLORS = Object.fromEntries(
  Object.entries(COLOR_INDEX).map(([id, colorIndex]) => [
    id,
    temperatureToLinearRgb(colorIndexToTemperature(colorIndex)),
  ]),
) as Record<PlanetId, Vec3>;
