import { combine, cross, dot, normalize, RAD, type Vec3 } from '../math/vec3.ts';

/**
 * 光在水滴内反射一次，偏转最小的一束最亮，由此得出虹与对日点的夹角。
 * n 为水的折射率：红光约 1.331，紫光约 1.343。
 */
function bowRadius(n: number) {
  const incidence = Math.acos(Math.sqrt((n * n - 1) / 3));
  return 4 * Math.asin(Math.sin(incidence) / n) - 2 * incidence;
}

/** 虹的内外两缘与对日点的夹角，约 40.6° 与 42.4° */
export const RAINBOW = { violet: bowRadius(1.343), red: bowRadius(1.331) };

/** 光穿过六角冰晶中相隔一面的两个侧面，相当于 60° 的棱镜；红光的折射率约 1.306 */
const [PRISM, ICE_INDEX] = [60 * RAD, 1.306];

/** 22° 晕的内缘与日月的夹角，约 21.5°：偏转不会更小，因此内缘清晰，向外渐淡 */
export const HALO_RADIUS = 2 * Math.asin(ICE_INDEX * Math.sin(PRISM / 2)) - PRISM;

/** 虹的中心在太阳的正对面：太阳升起后、高于虹的半径之前，才有一段在地平线以上 */
export const isBowUp = (sunAltitude: number) => sunAltitude > 0 && sunAltitude < RAINBOW.red;

/** 太阳升起后看日晕，此时月光太弱，看不见月晕；日月都没有升起时为 null */
export function haloSource(sunAltitude: number, moonAltitude: number): 'Sun' | 'Moon' | null {
  if (sunAltitude > 0) return 'Sun';
  return moonAltitude > 0 ? 'Moon' : null;
}

/** 足以在长焦下也不露出折线 */
const SEGMENTS = 360;

/** 以某个方向为中心的一圈，由最低处起，绕过最高处，回到最低处 */
export function circleAround(center: Vec3, radius: number): Vec3[] {
  const upright: Vec3 = Math.abs(center[2]) < 0.9999 ? [0, 0, 1] : [0, 1, 0];
  const up = normalize(combine([1, upright], [-dot(upright, center), center]));
  const side = cross(center, up);
  return Array.from({ length: SEGMENTS + 1 }, (_, i) => {
    const turn = (2 * Math.PI * i) / SEGMENTS;
    const outward = combine([-Math.cos(turn), up], [Math.sin(turn), side]);
    return combine([Math.cos(radius), center], [Math.sin(radius), outward]);
  });
}
