import { type EarthShadow, earthShadowAt } from '../astro/eclipse.ts';
import { type BodyState, celestialToHorizontal, computeBody } from '../astro/ephemeris.ts';
import type { Site } from '../astro/horizontal.ts';
import { combine, normalize, RAD, type Vec3 } from '../math/vec3.ts';
import { lightInShadow } from './earth-shadow.ts';
import { hiddenHalfAngle, type MoonShadow, moonShadowAt, SUN_RINGS } from './moon-shadow.ts';

/** 日月被食以后剩下的部分 */
export interface Remnant {
  /** 剩余的光与未食时之比 */
  light: number;
  /** 仍在发光的面积占圆面的比例 */
  area: number;
  /** 剩余部分的平均亮度（越亮处权重越大）与未食时圆面的平均亮度之比；全被遮住时为 0 */
  luminance: number;
  /** 光的重心相对圆心的位移，弧度；坐标系同输入 */
  shift: Vec3;
}

/** 累加圆面各处剩余的光 */
function sumUp(
  parts: { area: number; luminance: number; along: number }[],
  direction: Vec3,
  angularRadius: number,
): Remnant {
  const total = (weigh: (part: (typeof parts)[number]) => number) =>
    parts.reduce((sum, part) => sum + weigh(part), 0);
  const light = total(({ area, luminance }) => area * luminance);
  if (light === 0) return { light: 0, area: 0, luminance: 0, shift: [0, 0, 0] };
  const mean = total(({ area, luminance }) => area * luminance ** 2) / light;
  const along = total(({ area, luminance, along }) => area * luminance * along) / light;
  return {
    light,
    // 与剩余部分同样亮、同样多光的面积；影中暗处的贡献因此很小
    area: Math.min(1, light / mean),
    luminance: mean,
    shift: combine([along * angularRadius, direction]),
  };
}

/** 日食时露在月面之外的日面 */
export function remnantOfSun({ offset }: MoonShadow, sun: BodyState, moon: BodyState) {
  const moonRadius = moon.angularRadius / sun.angularRadius;
  const separation = Math.hypot(...offset) / sun.angularRadius;
  const parts = SUN_RINGS.map(({ radius, area, luminance }) => {
    const hidden = hiddenHalfAngle(radius, moonRadius, separation);
    const shown = 1 - hidden / Math.PI;
    // 露出的圆弧背对月心一侧，其重心为 r·sin θ / (π − θ)
    const along = shown > 0 ? -(radius * Math.sin(hidden)) / (Math.PI * shown) : 0;
    return { area: area * shown, luminance, along };
  });
  return sumUp(parts, normalize(offset), sun.angularRadius);
}

const [RINGS, SECTORS] = [16, 24];

/** 月食时的月面。满月处处同样明亮，明暗只取决于在地影中的位置 */
export function remnantOfMoon(shadow: EarthShadow, moon: BodyState) {
  const distance = Math.hypot(...shadow.offset);
  const parts = Array.from({ length: RINGS * SECTORS }, (_, i) => {
    const radius = Math.sqrt((Math.floor(i / SECTORS) + 0.5) / RINGS);
    const along = radius * Math.cos((((i % SECTORS) + 0.5) / SECTORS) * 2 * Math.PI);
    const apart = Math.sqrt(distance ** 2 + 2 * distance * along + radius ** 2);
    return { area: 1 / (RINGS * SECTORS), luminance: lightInShadow(apart, shadow), along };
  });
  return sumUp(parts, normalize(shadow.offset), moon.angularRadius);
}

/** 离满月这么近时才可能有月食，弧度；半影与月面的视半径合计约 1.6° */
const NEAR_FULL = 2 * RAD;

/** 月亮正在经过的地影；没有月食时为 null */
export function earthShadowNear(timeMs: number, { phaseAngle }: BodyState): EarthShadow | null {
  if (phaseAngle > NEAR_FULL) return null;
  const shadow = earthShadowAt(timeMs);
  return Math.hypot(...shadow.offset) < shadow.penumbra + 1 ? shadow : null;
}

/** 太阳或月亮此刻的光与未食时之比；全食的太阳为 0 */
export function lightLeft(id: 'Sun' | 'Moon', timeMs: number, site: Site) {
  const moon = computeBody('Moon', timeMs, site);
  if (id === 'Moon') {
    const shadow = earthShadowNear(timeMs, moon);
    return shadow ? remnantOfMoon(shadow, moon).light : 1;
  }
  const sun = computeBody('Sun', timeMs, site);
  const shadow = moonShadowAt(sun, moon, celestialToHorizontal(timeMs, site));
  return shadow ? remnantOfSun(shadow, sun, moon).light : 1;
}
