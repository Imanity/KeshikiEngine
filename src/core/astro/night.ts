import { type AstroTime, Body, SearchAltitude } from 'astronomy-engine';
import { rotate } from '../math/mat3.ts';
import { RAD } from '../math/vec3.ts';
import {
  type BodyId,
  bodyDirection,
  celestialToHorizontal,
  computeBody,
  toObserver,
} from './ephemeris.ts';
import type { Site } from './horizontal.ts';
import { horizonRefraction } from './refraction.ts';

export const DAY_MS = 86_400_000;
/** 天文昏影终与晨光始的太阳高度 */
const ASTRONOMICAL_TWILIGHT_DEG = -18;

/** 自某日正午起 24 小时内的事件，UTC 毫秒；极昼极夜等不发生时为 null。 */
export interface NightEvents {
  sunset: number | null;
  dusk: number | null;
  dawn: number | null;
  sunrise: number | null;
  moonrise: number | null;
  moonset: number | null;
}

const toMs = (time: AstroTime | null) => time?.date.getTime() ?? null;

export function nightEvents(noonMs: number, site: Site): NightEvents {
  const observer = toObserver(site);
  const start = new Date(noonMs);
  /** 以上边缘为准。不用 SearchRiseSet：它按海拔折减地平折射，与 findPassage 所依的历书惯例不同 */
  const riseSet = (id: 'Sun' | 'Moon', direction: 1 | -1) => {
    const search = (radiusAtMs: number) => {
      const { angularRadius } = computeBody(id, radiusAtMs, site);
      const altitudeDeg = -(horizonRefraction(site) + angularRadius) / RAD;
      return toMs(SearchAltitude(Body[id], observer, direction, start, 1, altitudeDeg));
    };
    const rough = search(noonMs);
    // 月亮的视半径在一夜之间也会改变，以升落那一刻的为准
    return rough === null ? null : search(rough);
  };
  const twilight = (direction: 1 | -1) =>
    toMs(SearchAltitude(Body.Sun, observer, direction, start, 1, ASTRONOMICAL_TWILIGHT_DEG));
  return {
    sunset: riseSet('Sun', -1),
    dusk: twilight(-1),
    dawn: twilight(1),
    sunrise: riseSet('Sun', 1),
    moonrise: riseSet('Moon', 1),
    moonset: riseSet('Moon', -1),
  };
}

/** 真高度，弧度，不含折射。 */
export const bodyAltitude = (id: BodyId, timeMs: number, site: Site) =>
  Math.asin(
    rotate(celestialToHorizontal(timeMs, site), bodyDirection(id, timeMs, site).direction)[2],
  );

/** 自某时刻起 24 小时内太阳与月亮的高度，弧度，首尾均包含。 */
export function sampleAltitudes(startMs: number, site: Site, count: number) {
  const times = Array.from({ length: count }, (_, i) => startMs + (i / (count - 1)) * DAY_MS);
  return {
    sun: times.map((time) => bodyAltitude('Sun', time, site)),
    moon: times.map((time) => bodyAltitude('Moon', time, site)),
  };
}

/** 太阳低于某高度（度）；默认为天文夜，即天已完全黑下来 */
export const isDark = (timeMs: number, site: Site, sunDeg = ASTRONOMICAL_TWILIGHT_DEG) =>
  bodyAltitude('Sun', timeMs, site) < sunDeg * RAD;

/** 当前已天黑则返回当前，否则返回下一次天文昏影终；极昼时返回当前。 */
export function nextDarkTime(timeMs: number, site: Site) {
  if (isDark(timeMs, site)) return timeMs;
  return nightEvents(timeMs, site).dusk ?? timeMs;
}
