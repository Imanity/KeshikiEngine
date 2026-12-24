import {
  type AstroTime,
  Body,
  EclipseKind,
  GeoMoon,
  GeoVector,
  NextLocalSolarEclipse,
  NextLunarEclipse,
  SearchLocalSolarEclipse,
  SearchLunarEclipse,
} from 'astronomy-engine';
import { angleBetween, combine, dot, normalize, type Vec3 } from '../math/vec3.ts';
import { type BodyState, computeBody, KM_PER_AU, RADIUS_KM, toObserver } from './ephemeris.ts';
import type { Site } from './horizontal.ts';
import { bodyAltitude } from './night.ts';
import { HORIZON_REFRACTION } from './refraction.ts';

/** 投下地影的半径：地球平均半径加上使本影看来更大的 88 km 大气。astronomy-engine 求接触时刻时用同一数值 */
const SHADOW_RADIUS_KM = 6371 + 88;

/** 食分：日面直径被遮住的比例；全食时大于 1 */
export const solarMagnitude = (sun: BodyState, moon: BodyState) =>
  (sun.angularRadius + moon.angularRadius - angleBetween(sun.direction, moon.direction)) /
  (2 * sun.angularRadius);

/** 半径为 a 的圆面被半径为 b、圆心相距 distance 的圆面遮住的面积比例 */
export function overlap(a: number, b: number, distance: number) {
  if (distance >= a + b) return 0;
  if (distance <= Math.abs(a - b)) return Math.min(1, (b / a) ** 2);
  const x = (a * a - b * b + distance * distance) / (2 * distance);
  const segment = (radius: number, height: number) =>
    radius ** 2 * Math.acos(height / radius) - height * Math.sqrt(radius ** 2 - height ** 2);
  return (segment(a, x) + segment(b, distance - x)) / (Math.PI * a * a);
}

/** 月球处的地影，长度以月球半径为单位 */
export interface EarthShadow {
  /** 由太阳指向地球的方向，J2000 */
  axis: Vec3;
  /** 月心相对影轴的位移，J2000，与影轴垂直 */
  offset: Vec3;
  /** 本影与半影的半径 */
  umbra: number;
  penumbra: number;
}

/** 与 astronomy-engine 求月食时的算法相同。 */
export function earthShadowAt(timeMs: number): EarthShadow {
  const time = new Date(timeMs);
  const sun = GeoVector(Body.Sun, time, true);
  const moon = GeoMoon(time);
  const axis = normalize([-sun.x, -sun.y, -sun.z]);
  const center: Vec3 = [moon.x, moon.y, moon.z];
  const along = dot(center, axis);
  const unit = RADIUS_KM.Moon / KM_PER_AU;
  const reach = 1 + along / sun.Length();
  return {
    axis,
    offset: combine([1 / unit, center], [-along / unit, axis]),
    umbra: (RADIUS_KM.Sun - reach * (RADIUS_KM.Sun - SHADOW_RADIUS_KM)) / RADIUS_KM.Moon,
    penumbra: (reach * (RADIUS_KM.Sun + SHADOW_RADIUS_KM) - RADIUS_KM.Sun) / RADIUS_KM.Moon,
  };
}

/** 本影食分：月面直径没入本影的比例；半影月食为负 */
export const umbralMagnitude = ({ offset, umbra }: EarthShadow) =>
  (umbra + 1 - Math.hypot(...offset)) / 2;

const SOLAR_KINDS = {
  [EclipseKind.Partial]: '日偏食',
  [EclipseKind.Annular]: '日环食',
  [EclipseKind.Total]: '日全食',
};
const LUNAR_KINDS = {
  [EclipseKind.Penumbral]: '半影月食',
  [EclipseKind.Partial]: '月偏食',
  [EclipseKind.Total]: '月全食',
};
const nameOf = (kinds: Partial<Record<EclipseKind, string>>, kind: EclipseKind) => {
  const name = kinds[kind];
  if (!name) throw new Error(`没有预料到的食的类型 ${kind}`);
  return name;
};

export interface Contact {
  /** 初亏、食既、食甚、生光、复圆，以及半影食始、半影食终 */
  name: string;
  timeMs: number;
  /** 此刻至少有一部分在平直的地平线以上 */
  risen: boolean;
}

export interface Eclipse {
  body: 'Sun' | 'Moon';
  /** 日偏食、日环食、日全食、半影月食、月偏食、月全食 */
  kind: string;
  /** 食甚时的食分；半影月食为负 */
  magnitude: number;
  /** 按时间先后 */
  contacts: Contact[];
  peakMs: number;
}

const isRisen = (body: Eclipse['body'], timeMs: number, site: Site) => {
  const refraction = site.refraction === false ? 0 : HORIZON_REFRACTION;
  const { angularRadius } = computeBody(body, timeMs, site);
  return bodyAltitude(body, timeMs, site) > -(refraction + angularRadius);
};

function toEclipse(
  body: Eclipse['body'],
  kind: string,
  site: Site,
  peakMs: number,
  magnitude: number,
  moments: [name: string, timeMs: number][],
): Eclipse {
  const contacts = moments
    .toSorted((a, b) => a[1] - b[1])
    .map(([name, timeMs]) => ({ name, timeMs, risen: isRisen(body, timeMs, site) }));
  return { body, kind, magnitude, contacts, peakMs };
}

function solarEclipse(info: ReturnType<typeof SearchLocalSolarEclipse>, site: Site) {
  const moments: [string, { time: AstroTime } | undefined][] = [
    ['初亏', info.partial_begin],
    ['食既', info.total_begin],
    ['食甚', info.peak],
    ['生光', info.total_end],
    ['复圆', info.partial_end],
  ];
  const peakMs = info.peak.time.date.getTime();
  const [sun, moon] = (['Sun', 'Moon'] as const).map((id) => computeBody(id, peakMs, site));
  return toEclipse(
    'Sun',
    nameOf(SOLAR_KINDS, info.kind),
    site,
    peakMs,
    solarMagnitude(sun, moon),
    moments.flatMap(([name, event]) => (event ? [[name, event.time.date.getTime()]] : [])),
  );
}

const MINUTE_MS = 60_000;

function lunarEclipse(info: ReturnType<typeof SearchLunarEclipse>, site: Site) {
  const peakMs = info.peak.date.getTime();
  // 半长为 0 即没有这一阶段
  const stages: [first: string, last: string, halfMinutes: number][] = [
    ['半影食始', '半影食终', info.sd_penum],
    ['初亏', '复圆', info.sd_partial],
    ['食既', '生光', info.sd_total],
  ];
  return toEclipse(
    'Moon',
    nameOf(LUNAR_KINDS, info.kind),
    site,
    peakMs,
    umbralMagnitude(earthShadowAt(peakMs)),
    [
      ['食甚', peakMs],
      ...stages.flatMap(([first, last, half]): [string, number][] =>
        half > 0
          ? [
              [first, peakMs - half * MINUTE_MS],
              [last, peakMs + half * MINUTE_MS],
            ]
          : [],
      ),
    ],
  );
}

/** 一次食最长约 6 小时，从食甚往前查这么久，正在进行的才不会漏掉 */
const LONGEST_MS = 6 * 3_600_000;
const SAMPLE_MS = 5 * MINUTE_MS;

/** 食的首尾；有本影食时不计几乎看不出的半影阶段 */
export function eclipseSpan({ contacts, kind }: Eclipse): [from: number, to: number] {
  const shown =
    kind === '半影月食' ? contacts : contacts.filter(({ name }) => !name.startsWith('半影'));
  return [shown[0].timeMs, shown[shown.length - 1].timeMs];
}

/** 某地能看到其中一部分的 */
function isVisible(eclipse: Eclipse, site: Site) {
  const [from, to] = eclipseSpan(eclipse);
  for (let time = from; time < to; time += SAMPLE_MS)
    if (isRisen(eclipse.body, time, site)) return true;
  return isRisen(eclipse.body, to, site);
}

/** 某地能看到的各次日食或月食，自 fromMs 时尚未结束的算起，按时间先后。 */
export function* eclipsesFrom(body: Eclipse['body'], fromMs: number, site: Site) {
  const start = new Date(fromMs - LONGEST_MS);
  const observer = toObserver(site);
  const isWanted = (eclipse: Eclipse) =>
    eclipseSpan(eclipse)[1] > fromMs && isVisible(eclipse, site);
  if (body === 'Sun') {
    let info = SearchLocalSolarEclipse(start, observer);
    for (;;) {
      const eclipse = solarEclipse(info, site);
      if (isWanted(eclipse)) yield eclipse;
      info = NextLocalSolarEclipse(info.peak.time, observer);
    }
  }
  let info = SearchLunarEclipse(start);
  for (;;) {
    const eclipse = lunarEclipse(info, site);
    if (isWanted(eclipse)) yield eclipse;
    info = NextLunarEclipse(info.peak);
  }
}
