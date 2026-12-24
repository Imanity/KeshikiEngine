import { type AstroTime, Body, SearchAltitude, SearchRiseSet } from 'astronomy-engine';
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
  /** 以上边缘为准；SearchRiseSet 总是计入折射，不计时改求几何高度 */
  const riseSet = (body: Body.Sun | Body.Moon, direction: 1 | -1) => {
    if (site.refraction !== false) return toMs(SearchRiseSet(body, observer, direction, start, 1));
    const radiusDeg = computeBody(body, noonMs, site).angularRadius / RAD;
    return toMs(SearchAltitude(body, observer, direction, start, 1, -radiusDeg));
  };
  const twilight = (direction: 1 | -1) =>
    toMs(SearchAltitude(Body.Sun, observer, direction, start, 1, ASTRONOMICAL_TWILIGHT_DEG));
  return {
    sunset: riseSet(Body.Sun, -1),
    dusk: twilight(-1),
    dawn: twilight(1),
    sunrise: riseSet(Body.Sun, 1),
    moonrise: riseSet(Body.Moon, 1),
    moonset: riseSet(Body.Moon, -1),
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
