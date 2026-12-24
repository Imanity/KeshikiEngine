import { rotate } from '../math/mat3.ts';
import { combine, normalize, type Vec3 } from '../math/vec3.ts';
import { celestialToHorizontal } from './ephemeris.ts';
import { type Site, toHorizontal } from './horizontal.ts';
import { airDensityAt, applyRefraction, horizonRefraction } from './refraction.ts';
import { type SkyObject, sightingOf } from './sky-object.ts';

const HOUR_MS = 3_600_000;
export const SIDEREAL_DAY_MS = 86_164_091;
const STEP_MS = 5 * 60_000;
/** 楼与楼之间的空隙很窄，要查得更密 */
const FINE_STEP_MS = 20_000;
/** 在高处，实际的天际线可低于平直地平线，天体因此早升晚落 */
const DIP_MS = 0.5 * HOUR_MS;
/** 二分到 0.02 秒以内：写成分钟时，才会与 nightEvents 一致 */
const BISECTIONS = 14;

export type Span = [from: number, to: number];

/** 轨迹上的一点 */
export interface PathPoint {
  timeMs: number;
  /** 视方向，地平坐标系 */
  apparent: Vec3;
}

/** 天体的一次东升西落。时刻为 UTC 毫秒 */
export interface Passage {
  /** 上中天，即最高的时刻 */
  transit: number;
  /** 中天时的视高度，弧度；为负则始终在地平线下 */
  highest: number;
  /** 越过平直地平线的时刻；恒显或恒隐时为 null */
  rise: number | null;
  set: number | null;
  /** 不被山与建筑遮挡的各段时间；恒显的天体取中天前后各半天。地形未知时为 null */
  clear: Span[] | null;
}

/** 时角，弧度，向西为正，−π..π */
const hourAngle = ([east, north, up]: Vec3, latitude: number) =>
  Math.atan2(-east, up * Math.cos(latitude) - north * Math.sin(latitude));

type Visibility = (timeMs: number) => boolean;

/** 某方位上，天空由多高处开始，弧度 */
export type Horizon = (azimuth: number) => number;

/** 从可见的 inside 到不可见的 outside，返回最后可见的时刻 */
function crossing(visible: Visibility, inside: number, outside: number) {
  for (let i = 0; i < BISECTIONS; i++) {
    const middle = (inside + outside) / 2;
    if (visible(middle)) inside = middle;
    else outside = middle;
  }
  return inside;
}

/** 从某时刻起向前或向后，直到不再可见；半天内一直可见则为 null。 */
function lastVisible(visible: Visibility, from: number, direction: 1 | -1) {
  if (!visible(from)) return null;
  for (let elapsed = STEP_MS; elapsed <= 12 * HOUR_MS; elapsed += STEP_MS) {
    const time = from + direction * elapsed;
    if (!visible(time)) return crossing(visible, time - direction * STEP_MS, time);
  }
  return null;
}

/** 一段时间中每隔 stepMs 的整倍数时刻，含首尾 */
export function moments([from, to]: Span, stepMs: number) {
  const times = [from];
  for (let time = Math.floor(from / stepMs + 1) * stepMs; time < to; time += stepMs)
    times.push(time);
  return [...times, to];
}

/** 两个时刻之间可见的各段；短于步长的缺口可能漏掉 */
export function visibleSpans(visible: Visibility, from: number, to: number, stepMs = STEP_MS) {
  const spans: Span[] = [];
  let start = visible(from) ? from : null;
  for (let time = from; time < to; time += stepMs) {
    const next = time + stepMs;
    if (visible(next)) start ??= crossing(visible, next, time);
    else if (start !== null) {
      spans.push([start, crossing(visible, time, next)]);
      start = null;
    }
  }
  if (start !== null) spans.push([start, to]);
  return spans;
}

/** 每隔 STEP_MS 精确求一次方向，其间沿直线插值：天空在此期间只转 1.25°，偏离不到 0.004° */
function interpolate(directionAt: (timeMs: number) => Vec3) {
  const knots = new Map<number, Vec3>();
  const knotAt = (index: number) => {
    const knot = knots.get(index) ?? directionAt(index * STEP_MS);
    knots.set(index, knot);
    return knot;
  };
  return (timeMs: number) => {
    const index = Math.floor(timeMs / STEP_MS);
    const share = timeMs / STEP_MS - index;
    return normalize(combine([1 - share, knotAt(index)], [share, knotAt(index + 1)]));
  };
}

/** 此刻在地平线上时为本次升落，否则为下一次。 */
export function findPassage(
  object: SkyObject,
  timeMs: number,
  site: Site,
  horizon: Horizon | null,
): Passage {
  const airDensity = airDensityAt(site);
  const sightAt = (time: number) => sightingOf(object, time, site);
  const trueDirection = (time: number) =>
    rotate(celestialToHorizontal(time, site), sightAt(time).direction);
  const isUp = (time: number) => {
    const { direction, angularRadius } = sightAt(time);
    // 日月以上边缘为准，其他天体以中心为准
    const limb = object.kind === '太阳系' ? angularRadius : 0;
    const altitude = Math.asin(rotate(celestialToHorizontal(time, site), direction)[2]);
    return altitude > -(horizonRefraction(site) + limb);
  };
  const apparent = interpolate((time) => applyRefraction(trueDirection(time), airDensity));

  const now = hourAngle(trueDirection(timeMs), site.latitude);
  const ahead = isUp(timeMs) || now < 0 ? -now : 2 * Math.PI - now;
  let transit = timeMs + (ahead / (2 * Math.PI)) * SIDEREAL_DAY_MS;
  // 月亮等自身移动的天体，中天时刻需要修正几次
  for (let i = 0; i < 4; i++)
    transit -= (hourAngle(trueDirection(transit), site.latitude) / (2 * Math.PI)) * SIDEREAL_DAY_MS;

  const rise = lastVisible(isUp, transit, -1);
  const set = lastVisible(isUp, transit, 1);
  const isClear = (above: Horizon) => (time: number) => {
    const [azimuth, altitude] = toHorizontal(apparent(time));
    return altitude > above(azimuth);
  };
  return {
    transit,
    highest: toHorizontal(apparent(transit))[1],
    rise,
    set,
    clear:
      horizon &&
      visibleSpans(
        isClear(horizon),
        rise === null ? transit - SIDEREAL_DAY_MS / 2 : rise - DIP_MS,
        set === null ? transit + SIDEREAL_DAY_MS / 2 : set + DIP_MS,
        FINE_STEP_MS,
      ),
  };
}
