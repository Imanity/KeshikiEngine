import { combine, RAD, type Vec3 } from '../math/vec3.ts';
import type { Site } from './horizontal.ts';

/** 升落时刻所计的地平折射，弧度。依历书惯例一律为 34′，不随海拔折减，便于与其他工具核对 */
export const horizonRefraction = ({ refraction }: Site) =>
  refraction === false ? 0 : (34 / 60) * RAD;

/** 国际标准大气中，某海拔与海平面的空气密度之比；折射量与密度成正比。 */
export const airDensityRatio = (elevationM: number) => (1 - 2.25577e-5 * elevationM) ** 4.2559;

/** 机位处使光线弯曲的空气的密度；不计折射时为 0 */
export const airDensityAt = ({ elevationM, refraction }: Site) =>
  refraction === false ? 0 : airDensityRatio(elevationM);

/**
 * 真高度 → 大气折射造成的抬升量，弧度。
 * Sæmundsson 1986，见 Meeus《天文算法》第 16 章，对应 1010 hPa、10 °C。
 * 公式在地平线下 5° 发散，因此 −1° 以下按线性减小到天底为 0。
 */
export function refraction(trueAltitude: number, airDensity: number) {
  const h = Math.max(-1, trueAltitude / RAD);
  const arcminutes = 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * RAD);
  const belowHorizon = Math.min(1, (trueAltitude / RAD + 90) / 89);
  return (arcminutes / 60) * RAD * airDensity * belowHorizon;
}

/** 真方向 → 视方向（地平坐标系）。与 shaders/atmosphere.glsl 的 applyRefraction 一致。 */
export function applyRefraction(direction: Vec3, airDensity: number): Vec3 {
  const horizontal = Math.hypot(direction[0], direction[1]);
  if (horizontal < 1e-9) return direction;
  const lift = refraction(Math.atan2(direction[2], horizontal), airDensity);
  const towardZenith = combine([-direction[2], direction], [1, [0, 0, 1]]);
  return combine([Math.cos(lift), direction], [Math.sin(lift) / horizontal, towardZenith]);
}
