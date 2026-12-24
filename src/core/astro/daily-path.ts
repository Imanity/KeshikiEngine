import { rotate } from '../math/mat3.ts';
import { toWallClock } from '../time/zone.ts';
import { bodyDirection, celestialToHorizontal } from './ephemeris.ts';
import type { Site } from './horizontal.ts';
import { moments, type PathPoint, type Span, visibleSpans } from './passage.ts';
import { airDensityAt, applyRefraction } from './refraction.ts';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** 在此前后寻找最近的一次出没；月亮最多隔 25 小时出没一次 */
const SEARCH_MS = 36 * HOUR_MS;
const SEARCH_STEP_MS = 10 * MINUTE_MS;
/** 相邻两点间的直线与实际相差不到 0.005° */
const STEP_MS = 5 * MINUTE_MS;
/** 各时区与 UTC 之差都是它的整数倍 */
const ZONE_STEP_MS = 15 * MINUTE_MS;

/** 太阳或月亮的中心在平直地平线以上的一次出没 */
export interface DailyPath {
  /** 在这段时间内，它一直是最近的一次出没，不必重算 */
  validFor: Span;
  points: PathPoint[];
  /** 当地时间的整点；date 为 YYYY-MM-DD，time 为 HH:mm */
  hours: (PathPoint & { date: string; time: string })[];
}

/** 距某时刻最近的一次出没，以及它最近的时间范围。不落时取前后共 24 小时，不升时为 null */
function nearestSpan(spans: Span[], timeMs: number): { span: Span | null; validFor: Span } {
  const hour = Math.floor(timeMs / HOUR_MS) * HOUR_MS;
  const distance = ([from, to]: Span) => Math.max(from - timeMs, timeMs - to, 0);
  const [span] = spans.toSorted((a, b) => distance(a) - distance(b));
  const thisHour: Span = [hour, hour + HOUR_MS];
  if (!span) return { span: null, validFor: thisHour };
  if (span[1] - span[0] > 24 * HOUR_MS) {
    const start = Math.min(Math.max(span[0], hour - 12 * HOUR_MS), span[1] - 24 * HOUR_MS);
    return { span: [start, start + 24 * HOUR_MS], validFor: thisHour };
  }
  const i = spans.indexOf(span);
  const before = spans[i - 1]?.[1] ?? timeMs - SEARCH_MS;
  const after = spans[i + 1]?.[0] ?? timeMs + SEARCH_MS;
  return { span, validFor: [(before + span[0]) / 2, (span[1] + after) / 2] };
}

/** 此刻所在的一次出没，在地平线下时取前后最近的一次；一天半内都不升起时为空。不计地形。 */
export function dailyPath(
  id: 'Sun' | 'Moon',
  timeMs: number,
  site: Site,
  timeZone: string,
): DailyPath {
  const airDensity = airDensityAt(site);
  const at = (time: number): PathPoint => {
    const horizontal = rotate(
      celestialToHorizontal(time, site),
      bodyDirection(id, time, site).direction,
    );
    return { timeMs: time, apparent: applyRefraction(horizontal, airDensity) };
  };
  const spans = visibleSpans(
    (time) => at(time).apparent[2] > 0,
    timeMs - SEARCH_MS,
    timeMs + SEARCH_MS,
    SEARCH_STEP_MS,
  );
  const { span, validFor } = nearestSpan(spans, timeMs);
  if (!span) return { validFor, points: [], hours: [] };
  return {
    validFor,
    points: moments(span, STEP_MS).map(at),
    hours: moments(span, ZONE_STEP_MS)
      .slice(1, -1)
      .map((time) => ({ timeMs: time, ...toWallClock(time, timeZone) }))
      .filter(({ time }) => time.endsWith(':00'))
      .map((clock) => ({ ...clock, ...at(clock.timeMs) })),
  };
}
