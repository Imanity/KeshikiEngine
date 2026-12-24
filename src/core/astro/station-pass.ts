import { RAD } from '../math/vec3.ts';
import type { Site } from './horizontal.ts';
import { bodyAltitude } from './night.ts';
import { moments, type PathPoint, type Span, visibleSpans } from './passage.ts';
import { airDensityAt, applyRefraction } from './refraction.ts';
import { lookAt, ORBIT_LIFETIME_MS, type Station, stationState } from './station.ts';

const SECOND_MS = 1000;
/** 低于此高度时又暗又容易被挡住，不算过境 */
const LOWEST = 10 * RAD;
/** 太阳落到这么低，天色才暗得足以看到 */
const DARK_ENOUGH = -6 * RAD;
const STEP_MS = 30 * SECOND_MS;

/** 看得到的一次过境：在 10° 以上、受到日光，而地面已经天黑 */
export interface StationPass {
  station: Station;
  from: number;
  to: number;
  /** 最高的时刻与当时的高度，弧度 */
  peakMs: number;
  peakAltitude: number;
  /** 最亮时的星等 */
  magnitude: number;
}

const altitudeAt = (station: Station, timeMs: number, site: Site) => {
  const look = lookAt(station, timeMs, site);
  return look && Math.asin(look.direction[2]);
};

/** 一段时间中各空间站看得到的过境，按时间先后 */
export function stationPasses(stations: Station[], [from, to]: Span, site: Site): StationPass[] {
  const passesOf = (station: Station) => {
    const isVisible = (timeMs: number) => {
      const look = lookAt(station, timeMs, site);
      return (
        look !== null &&
        look.light > 0 &&
        Math.asin(look.direction[2]) >= LOWEST &&
        bodyAltitude('Sun', timeMs, site) < DARK_ENOUGH
      );
    };
    return visibleSpans(isVisible, from, to, STEP_MS).map((span): StationPass => {
      const seen = moments(span, SECOND_MS).map((timeMs) => ({
        timeMs,
        altitude: altitudeAt(station, timeMs, site) ?? 0,
      }));
      const peak = seen.reduce((best, now) => (now.altitude > best.altitude ? now : best));
      const magnitudes = moments(span, STEP_MS).map(
        (timeMs) => stationState(station, timeMs, site)?.magnitude ?? Number.POSITIVE_INFINITY,
      );
      return {
        station,
        from: span[0],
        to: span[1],
        peakMs: peak.timeMs,
        peakAltitude: peak.altitude,
        magnitude: Math.min(...magnitudes),
      };
    });
  };
  return stations.flatMap(passesOf).sort((a, b) => a.from - b.from);
}

/** 这段时间都在根数可用的范围内 */
export const isCovered = ({ epochMs }: Station, [from, to]: Span) =>
  from >= epochMs - ORBIT_LIFETIME_MS && to <= epochMs + ORBIT_LIFETIME_MS;

/** 低轨道的空间站从升起到落下不超过一刻钟 */
const LONGEST_MS = 15 * 60 * SECOND_MS;
/** 过顶时每秒移动一度多 */
const POINT_STEP_MS = 3 * SECOND_MS;

/** 空间站此刻正在走的一段，从升起到落下 */
export interface StationTrack {
  points: PathPoint[];
  /** 其中受到日光的各段 */
  lit: PathPoint[][];
  /** 每个整分钟 */
  minutes: PathPoint[];
}

/** 在地平线下时为 null。不计地形 */
export function stationTrack(station: Station, timeMs: number, site: Site): StationTrack | null {
  const airDensity = airDensityAt(site);
  const at = (time: number): PathPoint[] => {
    const look = lookAt(station, time, site);
    return look ? [{ timeMs: time, apparent: applyRefraction(look.direction, airDensity) }] : [];
  };
  const isUp = (time: number) => (altitudeAt(station, time, site) ?? -1) > 0;
  if (!isUp(timeMs)) return null;
  // 起点取整，同一次过境中各点因此不随时刻变化
  const start = Math.floor(timeMs / STEP_MS) * STEP_MS;
  const span = visibleSpans(isUp, start - LONGEST_MS, start + LONGEST_MS, STEP_MS).find(
    ([from, to]) => from <= timeMs && timeMs <= to,
  );
  if (!span) return null;
  const isLit = (time: number) => (lookAt(station, time, site)?.light ?? 0) > 0;
  return {
    points: moments(span, POINT_STEP_MS).flatMap(at),
    lit: visibleSpans(isLit, ...span, STEP_MS).map((part) =>
      moments(part, POINT_STEP_MS).flatMap(at),
    ),
    minutes: moments(span, 60 * SECOND_MS)
      .slice(1, -1)
      .flatMap(at),
  };
}
