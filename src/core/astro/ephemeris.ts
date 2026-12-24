import {
  Body,
  Equator,
  GeoVector,
  Illumination,
  JupiterMoons,
  Observer,
  Rotation_EQJ_HOR,
  RotationAxis,
} from 'astronomy-engine';
import { type Mat3, rotate } from '../math/mat3.ts';
import { combine, cross, normalize, RAD, toLonLat, type Vec3 } from '../math/vec3.ts';
import { ECLIPTIC } from './ecliptic.ts';
import type { Site } from './horizontal.ts';

export const BODY_IDS = [
  'Sun',
  'Moon',
  'Mercury',
  'Venus',
  'Mars',
  'Jupiter',
  'Saturn',
  'Uranus',
  'Neptune',
] as const;
export type BodyId = (typeof BODY_IDS)[number];

export interface BodyState {
  /** 站心视方向（含光行时与光行差，不含大气折射），J2000 */
  direction: Vec3;
  magnitude: number;
  distanceAu: number;
  /** 视半径，弧度 */
  angularRadius: number;
  /** 相位角：在天体上看，太阳与地球的夹角，弧度 */
  phaseAngle: number;
}

export const KM_PER_AU = 149_597_870.7;
/** 赤道半径，km；IAU 2015 决议 B3 与工作组报告（Archinal 等 2018） */
export const RADIUS_KM: Record<BodyId, number> = {
  Sun: 695_700,
  Moon: 1_737.4,
  Mercury: 2_440.5,
  Venus: 6_051.8,
  Mars: 3_396.2,
  Jupiter: 71_492,
  Saturn: 60_268,
  Uranus: 25_559,
  Neptune: 24_764,
};

export const toObserver = ({ latitude, longitude, elevationM }: Site) =>
  new Observer(latitude / RAD, longitude / RAD, elevationM);

/** J2000 → 地平坐标系的旋转，含岁差、章动与恒星时。 */
export function celestialToHorizontal(timeMs: number, site: Site): Mat3 {
  const { rot } = Rotation_EQJ_HOR(new Date(timeMs), toObserver(site));
  const row = (axis: number, sign: number): Vec3 => [
    sign * rot[0][axis],
    sign * rot[1][axis],
    sign * rot[2][axis],
  ];
  // astronomy-engine 的地平系为 x 北、y 西、z 天顶
  return [row(1, -1), row(0, 1), row(2, 1)];
}

export function bodyDirection(id: BodyId, timeMs: number, site: Site) {
  const { vec, dist } = Equator(Body[id], new Date(timeMs), toObserver(site), false, true);
  return { direction: normalize([vec.x, vec.y, vec.z]), distanceAu: dist };
}

/** 太阳的视黄经，J2000，弧度。流星雨的活动以此计时，不受闰年影响。 */
export function solarLongitude(timeMs: number) {
  const { x, y, z } = GeoVector(Body.Sun, new Date(timeMs), true);
  return toLonLat(rotate(ECLIPTIC, [x, y, z]))[0];
}

export function computeBody(id: BodyId, timeMs: number, site: Site): BodyState {
  const { direction, distanceAu } = bodyDirection(id, timeMs, site);
  const { mag, phase_angle } = Illumination(Body[id], new Date(timeMs));
  return {
    direction,
    distanceAu,
    magnitude: mag,
    angularRadius: Math.asin(RADIUS_KM[id] / (distanceAu * KM_PER_AU)),
    phaseAngle: phase_angle * RAD,
  };
}

export const computeBodies = (timeMs: number, site: Site) =>
  Object.fromEntries(BODY_IDS.map((id) => [id, computeBody(id, timeMs, site)])) as Record<
    BodyId,
    BodyState
  >;

/** 圆面被照亮的比例 */
export const illuminatedFraction = ({ phaseAngle }: BodyState) => (1 + Math.cos(phaseAngle)) / 2;

/** J2000 → 天体固连坐标系：x 指向本初子午线，z 指向北极；IAU 自转模型。 */
export function bodyOrientation(id: BodyId, timeMs: number, distanceAu: number): Mat3 {
  // 看到的是光线出发时的朝向
  const { ra, dec, spin } = RotationAxis(Body[id], new Date(timeMs - distanceAu * LIGHT_MS_PER_AU));
  const [alpha, delta, w] = [ra * 15 * RAD, dec * RAD, spin * RAD];
  const pole: Vec3 = [
    Math.cos(delta) * Math.cos(alpha),
    Math.cos(delta) * Math.sin(alpha),
    Math.sin(delta),
  ];
  const node: Vec3 = [-Math.sin(alpha), Math.cos(alpha), 0];
  const x = combine([Math.cos(w), node], [Math.sin(w), cross(pole, node)]);
  return [x, cross(pole, x), pole];
}

const LIGHT_MS_PER_AU = 499_004.784;

/** 伽利略卫星在平均冲日时的星等，Morrison 等 1974；木星同时为 −2.70 等 */
const JUPITER_AT_OPPOSITION = -2.7;
const GALILEAN_MAGNITUDES = { io: 5.02, europa: 5.29, ganymede: 4.61, callisto: 5.65 };

/** 木星的四颗伽利略卫星，位置相对木星推算。 */
export function galileanMoons(timeMs: number, jupiter: BodyState) {
  const { direction, distanceAu, magnitude } = jupiter;
  const moons = JupiterMoons(new Date(timeMs - distanceAu * LIGHT_MS_PER_AU));
  return Object.entries(GALILEAN_MAGNITUDES).map(([name, atOpposition]) => {
    const { x, y, z } = moons[name as keyof typeof GALILEAN_MAGNITUDES];
    return {
      direction: normalize(combine([distanceAu, direction], [1, [x, y, z]])),
      magnitude: atOpposition + magnitude - JUPITER_AT_OPPOSITION,
    };
  });
}
