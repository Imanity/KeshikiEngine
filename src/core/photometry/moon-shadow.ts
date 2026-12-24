import { type BodyState, KM_PER_AU } from '../astro/ephemeris.ts';
import { type Mat3, rotate } from '../math/mat3.ts';
import { combine, dot, type Vec3 } from '../math/vec3.ts';
import { LIMB_DARKENING } from './discs.ts';
import { magnitudeToIlluminance } from './units.ts';

/** 日食时月影在大气中的分布。月影只有一二百千米宽，因此同一视线上远近各处的食分并不相同。 */
export interface MoonShadow {
  /** 机位处月心相对日心的方向之差，地平坐标系，弧度 */
  offset: Vec3;
  moonDistanceKm: number;
  /** 日月圆心相距 inner 以内时遮得最多，outer 以外时不再相交，弧度 */
  inner: number;
  outer: number;
  /** 两者之间剩余日光的立方根，按距离的平方根等分：如此变化平缓，少数几格就够准确 */
  profile: number[];
  /** 未食时太阳的照度，lx */
  illuminance: number;
}

const RINGS = 200;
/** 日面分成的圆环：半径以日面半径为 1，面积与光各占整个圆面的比例。按入射余弦等分，边缘自然更密 */
export const SUN_RINGS = Array.from({ length: RINGS }, (_, i) => {
  const mu = (i + 0.5) / RINGS;
  const area = (2 * mu) / RINGS;
  const luminance = (mu ** LIMB_DARKENING[1] * (LIMB_DARKENING[1] + 2)) / 2;
  return { radius: Math.sqrt(1 - mu * mu), area, luminance };
});

/** 半径 radius 的圆环被月面遮住的那段圆弧的半角；长度以日面半径为 1 */
export function hiddenHalfAngle(radius: number, moonRadius: number, separation: number) {
  const apart = Math.max(1e-9, separation);
  const cosine = (radius ** 2 + apart ** 2 - moonRadius ** 2) / (2 * radius * apart);
  return Math.acos(Math.min(1, Math.max(-1, cosine)));
}

/** 剩余的日光与未食时之比，计入临边昏暗 */
const remainingSunlight = (moonRadius: number, separation: number) =>
  SUN_RINGS.reduce((sum, { radius, area, luminance }) => {
    const shown = 1 - hiddenHalfAngle(radius, moonRadius, separation) / Math.PI;
    return sum + area * luminance * shown;
  }, 0);

export const PROFILE_SIZE = 32;

/** 没有日食时为 null。 */
export function moonShadowAt(sun: BodyState, moon: BodyState, celestial: Mat3): MoonShadow | null {
  const offset = rotate(celestial, combine([1, moon.direction], [-1, sun.direction]));
  const outer = sun.angularRadius + moon.angularRadius;
  if (Math.hypot(...offset) >= outer) return null;
  const inner = Math.abs(sun.angularRadius - moon.angularRadius);
  const profile = Array.from({ length: PROFILE_SIZE }, (_, i) => {
    const separation = inner + (outer - inner) * (i / (PROFILE_SIZE - 1)) ** 2;
    return Math.cbrt(
      remainingSunlight(moon.angularRadius / sun.angularRadius, separation / sun.angularRadius),
    );
  });
  return {
    offset,
    moonDistanceKm: moon.distanceAu * KM_PER_AU,
    inner,
    outer,
    profile,
    illuminance: magnitudeToIlluminance(sun.magnitude),
  };
}

/** 两圆心相距 separation 时剩余的日光。与 shaders/scattering.glsl 一致 */
export function sunlightLeft({ inner, outer, profile }: MoonShadow, separation: number) {
  const root = Math.sqrt(Math.min(1, Math.max(0, (separation - inner) / (outer - inner))));
  const position = root * (PROFILE_SIZE - 1);
  const index = Math.min(PROFILE_SIZE - 2, Math.floor(position));
  const share = position - index;
  return ((1 - share) * profile[index] + share * profile[index + 1]) ** 3;
}

/** 沿视线每前进 1 km，月心相对日心的方向改变多少 */
export const driftAlong = (view: Vec3, sun: Vec3, { moonDistanceKm }: MoonShadow) =>
  combine([-1 / moonDistanceKm, view], [dot(view, sun) / moonDistanceKm, sun]);

/**
 * 全食时，影外的光经多次散射仍能照进来，天顶因此并不全黑。
 * Emde & Mayer 2007（Atmos. Chem. Phys. 7, 2259）的三维辐射传输计算：天顶在 330 nm 降到平时的 1/9500，
 * 500 nm 降到 1/3700；按此趋势外推，550 nm 处约为 1/2800。
 */
export const LIGHT_FROM_OUTSIDE = 1 / 2800;
