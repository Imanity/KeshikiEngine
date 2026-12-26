import { RAD } from '../math/vec3.ts';
import type { Point } from '../photometry/pollution-atlas.ts';
import { GEOMAGNETIC_POLE, geomagnetic, magneticLocalTime } from './geomagnetism.ts';

const EARTH_KM = 6371;

/**
 * 极光带靠赤道一侧的边界，按磁地方时：纬度 = a + b·Kp，度。Carbary 2005 对 Polar 卫星紫外影像的拟合，
 * 系数取自 carbary-auroral-model 0.0.1（MIT）转录的表 1–4。白天 9–13 时没有数据，由两侧插值。
 */
const BOUNDARY: Record<number, [atRest: number, perKp: number]> = {
  0: [67.22, -1.89],
  1: [67.09, -1.91],
  2: [67.57, -1.99],
  3: [68.41, -2.06],
  4: [69.26, -2.07],
  5: [70.67, -2.39],
  6: [72.44, -2.99],
  7: [73.77, -2.38],
  8: [76.44, -2.63],
  14: [84.18, -3.09],
  15: [83.79, -3.46],
  16: [80.34, -3.09],
  17: [78.34, -2.99],
  18: [76.76, -3.07],
  19: [74.08, -2.66],
  20: [72.56, -2.6],
  21: [70.23, -2.23],
  22: [69.26, -2.24],
  23: [67.56, -1.88],
};
const HOURS = Object.keys(BOUNDARY).map(Number);

/** 极光带靠赤道一侧的边界在某一磁地方时的地磁纬度，弧度；南半球按对称计 */
export function ovalBoundary(kp: number, mlt: number) {
  const hour = ((mlt % 24) + 24) % 24;
  const above = HOURS.find((each) => each > hour) ?? HOURS[0];
  const below = HOURS.findLast((each) => each <= hour) ?? HOURS[HOURS.length - 1];
  const at = (each: number) => BOUNDARY[each][0] + BOUNDARY[each][1] * kp;
  const width = (above - below + 24) % 24;
  return RAD * (at(below) + ((at(above) - at(below)) * ((hour - below + 24) % 24)) / width);
}

/** 从地平线上看，假定极光的顶高到这里，km */
export const AURORA_TOP_KM = 200;

/** 高 heightKm 的光，从地面相距 arc（地心角，弧度）处看去的高度角 */
export const auroraAltitude = (heightKm: number, arc: number) =>
  Math.atan2(Math.cos(arc) - EARTH_KM / (EARTH_KM + heightKm), Math.sin(arc));

/** 极光的顶高出地平线 altitude 时，相距多远，地心角，弧度 */
export function viewArc(altitude: number) {
  const lowered = Math.acos((EARTH_KM / (EARTH_KM + AURORA_TOP_KM)) * Math.cos(altitude));
  return lowered - altitude;
}

/** 顶高出地平线这么多才算看得到：四周没有遮挡，用相机拍 */
export const VISIBLE_ALTITUDE = 5 * RAD;
const LOW_ALTITUDE = 15 * RAD;

/** 在头顶、低空、贴近地平线，或看不到 */
export type AuroraKind = 'overhead' | 'low' | 'horizon' | 'none';

export interface AuroraView {
  kind: AuroraKind;
  /** 顶的高度角，弧度；在头顶时为 90° */
  top: number;
  /** 朝向本半球地磁极的方位角，弧度 */
  azimuth: number;
  /** 地磁纬度，南半球为负，弧度 */
  magneticLatitude: number;
  /** 磁地方时，0–24 时 */
  mlt: number;
  /** 此处的磁地方时，极光带边界的地磁纬度，弧度 */
  boundary: number;
  /** 至少多大的 Kp 才能看到，以三分之一为一级；最大的 9 也看不到时为 null */
  neededKp: number | null;
}

function azimuthTo(from: Point, to: Point) {
  const apart = to.longitude - from.longitude;
  const east = Math.sin(apart) * Math.cos(to.latitude);
  const north =
    Math.cos(from.latitude) * Math.sin(to.latitude) -
    Math.sin(from.latitude) * Math.cos(to.latitude) * Math.cos(apart);
  return (Math.atan2(east, north) + 2 * Math.PI) % (2 * Math.PI);
}

function classify(kp: number, latitude: number, mlt: number) {
  const boundary = ovalBoundary(kp, mlt);
  if (latitude >= boundary) return { boundary, kind: 'overhead' as const, top: Math.PI / 2 };
  const top = auroraAltitude(AURORA_TOP_KM, boundary - latitude);
  const kind = top >= LOW_ALTITUDE ? 'low' : top >= VISIBLE_ALTITUDE ? 'horizon' : 'none';
  return { boundary, kind: kind as AuroraKind, top };
}

const KP_STEPS = Array.from({ length: 28 }, (_, i) => i / 3);

/** 某地此刻能否看到极光，在哪个方向、多高 */
export function auroraView(point: Point, timeMs: number, kp: number): AuroraView {
  const magnetic = geomagnetic(point);
  const latitude = Math.abs(magnetic.latitude);
  const mlt = magneticLocalTime(point, timeMs);
  const pole =
    magnetic.latitude >= 0
      ? GEOMAGNETIC_POLE
      : {
          latitude: -GEOMAGNETIC_POLE.latitude,
          longitude: GEOMAGNETIC_POLE.longitude + Math.PI,
        };
  return {
    ...classify(kp, latitude, mlt),
    azimuth: azimuthTo(point, pole),
    magneticLatitude: magnetic.latitude,
    mlt,
    neededKp: KP_STEPS.find((each) => classify(each, latitude, mlt).kind !== 'none') ?? null,
  };
}
