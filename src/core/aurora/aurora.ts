import { rotate } from '../math/mat3.ts';
import { combine, RAD, type Vec3 } from '../math/vec3.ts';
import type { Point } from '../photometry/pollution-atlas.ts';
import { EDGES_KM, meanShare, medianIntensity, type Shades, STEPS } from './emission.ts';
import { geomagnetic, type MagneticFrame, magneticFrame } from './geomagnetism.ts';
import { ovalBoundary } from './oval.ts';

export const EARTH_KM = 6371;
/** 足迹所在的高度，km：绿光最亮处 */
export const FOOT_KM = 110;

/** 某一时刻，机位四周的极光 */
export interface Aurora {
  kp: number;
  frame: MagneticFrame;
  /** 1 为北半球，−1 为南半球 */
  hemisphere: 1 | -1;
  /** 各整点磁地方时（由午夜起）极光带边界的地磁纬度，弧度 */
  boundaries: number[];
  /** 极光带里最亮处的中位强度，kR */
  intensity: { green: number; red: number };
  /** 沿磁力线每升高 1 km，水平移动多少 km，东、北分量；这里取反，由高处回到足迹 */
  lean: [east: number, north: number];
}

/** 磁地方时每小时一个 */
export const BOUNDARY_COUNT = 24;

/** 看得见的光最高处，从多远处仍在地平线以上，地心角，弧度 */
const FARTHEST = Math.acos(EARTH_KM / (EARTH_KM + EDGES_KM[STEPS]));

/** 机位四周的极光；整个极光带都在地平线以下时为 null */
export function auroraAt(point: Point, timeMs: number, kp: number): Aurora | null {
  const boundaries = Array.from({ length: BOUNDARY_COUNT }, (_, mlt) => ovalBoundary(kp, mlt));
  const { latitude } = geomagnetic(point);
  if (Math.abs(latitude) < Math.min(...boundaries) - FARTHEST) return null;
  const frame = magneticFrame(point, timeMs);
  const hemisphere = latitude < 0 ? -1 : 1;
  // 偶极场的磁倾角：tan I = 2 tan λ。越往高处越偏向赤道，回到足迹则向极
  const slant = 1 / (2 * Math.tan(Math.max(20 * RAD, Math.abs(latitude))));
  // 偶极轴在水平面上的投影，即地磁北
  const [east, north] = frame.axes[2];
  const length = Math.hypot(east, north) || 1;
  return {
    kp,
    frame,
    hemisphere,
    boundaries,
    intensity: medianIntensity(kp),
    lean: [(hemisphere * slant * east) / length, (hemisphere * slant * north) / length],
  };
}

/** 地面某处（离机位的东、北距离，km）上空的平均强度，kR */
export function meanIntensity(aurora: Aurora, [east, north]: [number, number]) {
  const { frame, hemisphere, boundaries, intensity } = aurora;
  const distance = Math.hypot(east, north);
  const arc = distance / EARTH_KM;
  const along = distance > 0 ? Math.sin(arc) / distance : 0;
  const up: Vec3 = [east * along, north * along, Math.cos(arc)];
  const [x, y, z] = combine([1, rotate(frame.axes, up)], [-1, frame.center]);
  const latitude = Math.atan2(hemisphere * z, Math.hypot(x, y));
  const hourAngle = Math.atan2(y, x);
  const hour = ((hourAngle / (2 * Math.PI)) * BOUNDARY_COUNT + BOUNDARY_COUNT) % BOUNDARY_COUNT;
  const before = Math.floor(hour) % BOUNDARY_COUNT;
  const boundary =
    boundaries[before] +
    (boundaries[(before + 1) % BOUNDARY_COUNT] - boundaries[before]) * (hour - Math.floor(hour));
  const share = meanShare((latitude - boundary) / RAD, hourAngle);
  return { green: share.green * intensity.green, red: share.red * intensity.red };
}

/** 视线离地 heightKm 时，脚下离机位多远（km），以及此处视线与水平面夹角的正弦 */
export function crossing([east, north, up]: Vec3, heightKm: number) {
  const level = Math.hypot(east, north);
  const cos = (level * EARTH_KM) / (EARTH_KM + heightKm);
  const sin = Math.sqrt(1 - cos * cos);
  return { distance: EARTH_KM * Math.atan2(sin * level - cos * up, cos * level + sin * up), sin };
}

/** 平滑的光只需粗略地累加：每次并过几层 */
const STRIDE = 4;

/** 某方向上极光的平均亮度，线性 RGB，cd/m²，未计消光；不含弧与褶皱，供测光与照亮地面 */
export function auroraGlow(aurora: Aurora, shades: Shades, direction: Vec3): Vec3 {
  if (direction[2] <= 0) return [0, 0, 0];
  const level = Math.hypot(direction[0], direction[1]) || 1;
  const heading = [direction[0] / level, direction[1] / level];
  const terms: [number, Vec3][] = [];
  for (let i = 0; i < STEPS; i += STRIDE) {
    const heightKm = (EDGES_KM[i] + EDGES_KM[i + STRIDE]) / 2;
    const { distance, sin } = crossing(direction, heightKm);
    const foot = heading.map((part, j) => part * distance + aurora.lean[j] * (heightKm - FOOT_KM));
    const { green, red } = meanIntensity(aurora, foot as [number, number]);
    for (let j = i; j < i + STRIDE; j++)
      terms.push([green / sin, shades.green[j]], [red / sin, shades.red[j]]);
  }
  return combine(...terms);
}
