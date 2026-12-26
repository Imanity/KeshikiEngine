import { bodyDirection, celestialToHorizontal } from '../astro/ephemeris.ts';
import { type Mat3, rotate, rotateInverse } from '../math/mat3.ts';
import { combine, dot, fromLonLat, RAD, toLonLat, type Vec3, wrapAngle } from '../math/vec3.ts';
import type { Point } from '../photometry/pollution-atlas.ts';

/** IGRF-14 于 2025.0 的一、二阶高斯系数，nT */
const IGRF = {
  g10: -29350.0,
  g11: -1410.3,
  h11: 4545.5,
  g20: -2556.2,
  g21: 2950.9,
  h21: -3133.6,
  g22: 1648.7,
  h22: -814.2,
};
const STRENGTH = Math.hypot(IGRF.g10, IGRF.g11, IGRF.h11);

/** 偶极轴在北半球穿出地面处，约 80.8°N、72.8°W */
export const GEOMAGNETIC_POLE: Point = {
  latitude: Math.PI / 2 - Math.acos(-IGRF.g10 / STRENGTH),
  longitude: Math.atan2(-IGRF.h11, -IGRF.g11),
};

/**
 * 偶极中心相对地心的位移，以地球半径计：Fraser-Smith 1987 的偏心偶极。
 * 比中心偶极更接近修正地磁纬度：后者在伦敦偏高约 3°。
 */
export const DIPOLE_CENTER: Vec3 = (() => {
  const { g10, g11, h11, g20, g21, h21, g22, h22 } = IGRF;
  const root3 = Math.sqrt(3);
  const square = STRENGTH ** 2;
  const l0 = 2 * g10 * g20 + root3 * (g11 * g21 + h11 * h21);
  const l1 = -g11 * g20 + root3 * (g10 * g21 + g11 * g22 + h11 * h22);
  const l2 = -h11 * g20 + root3 * (g10 * h21 - h11 * g22 + g11 * h22);
  const e = (l0 * g10 + l1 * g11 + l2 * h11) / (4 * square);
  return [
    (l1 - g11 * e) / (3 * square),
    (l2 - h11 * e) / (3 * square),
    (l0 - g10 * e) / (3 * square),
  ];
})();

/** 地理坐标系（x 向 0°E，z 向北极）→ 偶极坐标系（z 沿偶极轴） */
const TO_DIPOLE: Mat3 = [
  fromLonLat(GEOMAGNETIC_POLE.longitude, GEOMAGNETIC_POLE.latitude - Math.PI / 2),
  fromLonLat(GEOMAGNETIC_POLE.longitude + Math.PI / 2, 0),
  fromLonLat(GEOMAGNETIC_POLE.longitude, GEOMAGNETIC_POLE.latitude),
];

const toDipole = (surface: Vec3) => rotate(TO_DIPOLE, combine([1, surface], [-1, DIPOLE_CENTER]));

const pointOf = (v: Vec3): Point => {
  const [longitude, latitude] = toLonLat(v);
  return { latitude, longitude: wrapAngle(longitude) };
};

/** 地面某处的地磁经纬度，弧度 */
export const geomagnetic = ({ latitude, longitude }: Point): Point =>
  pointOf(toDipole(fromLonLat(longitude, latitude)));

/** 地磁经纬度所对的地面位置，弧度 */
export function geographic({ latitude, longitude }: Point): Point {
  const outward = rotateInverse(TO_DIPOLE, fromLonLat(longitude, latitude));
  const along = dot(outward, DIPOLE_CENTER);
  const distance = -along + Math.sqrt(along ** 2 - dot(DIPOLE_CENTER, DIPOLE_CENTER) + 1);
  return pointOf(combine([1, DIPOLE_CENTER], [distance, outward]));
}

/** 太阳直射处的方向，地理坐标系 */
function towardSun(timeMs: number): Vec3 {
  const origin = { latitude: 0, longitude: 0, elevationM: 0 };
  // 站在 0°N 0°E，天顶、正东、正北恰是地理坐标系的三根轴
  const { direction } = bodyDirection('Sun', timeMs, origin);
  const [east, north, up] = rotate(celestialToHorizontal(timeMs, origin), direction);
  return [up, east, north];
}

const magneticNoon = (timeMs: number) => pointOf(toDipole(towardSun(timeMs))).longitude;

/** 磁地方时，0–24 时：正对太阳的磁子午线上为 12 时 */
export function magneticLocalTime(point: Point, timeMs: number) {
  const hours = 12 + (geomagnetic(point).longitude - magneticNoon(timeMs)) / (15 * RAD);
  return ((hours % 24) + 24) % 24;
}

/** 由机位看四周的地磁坐标 */
export interface MagneticFrame {
  /** 地平坐标系（东、北、天顶）→ 偶极坐标系，x 轴指向磁午夜 */
  axes: Mat3;
  /** 偶极中心，偶极坐标系，以地球半径计 */
  center: Vec3;
}

export function magneticFrame({ latitude, longitude }: Point, timeMs: number): MagneticFrame {
  const midnight = magneticNoon(timeMs) + Math.PI;
  const [cos, sin] = [Math.cos(midnight), Math.sin(midnight)];
  const turn = ([x, y, z]: Vec3): Vec3 => [cos * x + sin * y, -sin * x + cos * y, z];
  const [east, north, up] = [
    fromLonLat(longitude + Math.PI / 2, 0),
    fromLonLat(longitude + Math.PI, Math.PI / 2 - latitude),
    fromLonLat(longitude, latitude),
  ].map((axis) => turn(rotate(TO_DIPOLE, axis)));
  return {
    axes: [0, 1, 2].map((i) => [east[i], north[i], up[i]]) as Mat3,
    center: turn(rotate(TO_DIPOLE, DIPOLE_CENTER)),
  };
}
