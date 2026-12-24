import { solarLongitude } from '../astro/ephemeris.ts';
import type { SkyObject } from '../astro/sky-object.ts';
import { fromLonLat, RAD, type Vec3, wrapAngle } from '../math/vec3.ts';

/** 活动的一个组成部分：强度占比，以及极大之前、之后每度太阳黄经 log₁₀(ZHR) 的变化 */
type Component = [share: number, rise: number, fall: number];

export interface Shower {
  /** IAU 代号 */
  id: string;
  names: [zh: string, en: string, ja: string];
  /** 极大时的太阳黄经，J2000，度 */
  peak: number;
  /** 极大时的 ZHR：辐射点在天顶、极限星等 6.5 时，一人每小时看到的数量 */
  zhr: number;
  /** 星等分布指数：每暗 1 等，累计数量增加的倍数 */
  r: number;
  /** 进入大气的速度，km/s */
  speed: number;
  /** 极大时辐射点的赤经、赤纬，J2000，度 */
  radiant: [number, number];
  /** 太阳黄经每增加 1°，辐射点赤经、赤纬的变化，度 */
  drift: [number, number];
  activity: Component[];
}

/**
 * 主要流星雨。极大时刻、ZHR、r、速度与辐射点取自 IMO 2027 Meteor Shower Calendar 表 5；
 * 漂移由其表 6 拟合，活动期内误差不超过 2.5°，极大附近约 1°。
 * 活动的起落取自 Jenniskens 1994（A&A 287, 990），数值见 ECSS-E-ST-10-04C 表 C-2。
 */
export const SHOWERS: Shower[] = [
  {
    id: 'QUA',
    names: ['象限仪座流星雨', 'Quadrantids', 'しぶんぎ座流星群'],
    peak: 283.15,
    zhr: 80,
    r: 2.1,
    speed: 41,
    radiant: [230, 49],
    drift: [0.65, -0.19],
    activity: [
      [110, 2.5, 2.5],
      [20, 0.37, 0.45],
    ],
  },
  {
    id: 'LYR',
    names: ['天琴座流星雨', 'Lyrids', '4月こと座流星群'],
    peak: 32.32,
    zhr: 18,
    r: 2.1,
    speed: 49,
    radiant: [271, 34],
    drift: [1.07, 0],
    activity: [[1, 0.22, 0.22]],
  },
  {
    id: 'ETA',
    names: ['宝瓶座 η 流星雨', 'eta Aquariids', 'みずがめ座η流星群'],
    peak: 45.5,
    zhr: 50,
    r: 2.4,
    speed: 66,
    radiant: [338, -1],
    drift: [0.88, 0.42],
    activity: [[1, 0.08, 0.08]],
  },
  {
    id: 'SDA',
    names: ['宝瓶座 δ 南支流星雨', 'Southern delta Aquariids', 'みずがめ座δ南流星群'],
    peak: 128,
    zhr: 25,
    r: 2.5,
    speed: 41,
    radiant: [340, -16],
    drift: [0.78, 0.23],
    activity: [[1, 0.091, 0.091]],
  },
  {
    id: 'PER',
    names: ['英仙座流星雨', 'Perseids', 'ペルセウス座流星群'],
    peak: 140,
    zhr: 110,
    r: 2.2,
    speed: 59,
    radiant: [48, 58],
    drift: [1.44, 0.22],
    activity: [
      [70, 0.35, 0.35],
      [23, 0.05, 0.092],
    ],
  },
  {
    id: 'ORI',
    names: ['猎户座流星雨', 'Orionids', 'オリオン座流星群'],
    peak: 208,
    zhr: 20,
    r: 2.5,
    speed: 66,
    radiant: [95, 16],
    drift: [0.65, 0.08],
    activity: [[1, 0.12, 0.12]],
  },
  {
    id: 'LEO',
    names: ['狮子座流星雨', 'Leonids', 'しし座流星群'],
    peak: 235.27,
    zhr: 15,
    r: 2.5,
    speed: 71,
    radiant: [152, 22],
    drift: [0.59, -0.27],
    activity: [
      [19, 0.55, 0.55],
      [4, 0.025, 0.15],
    ],
  },
  {
    id: 'GEM',
    names: ['双子座流星雨', 'Geminids', 'ふたご座流星群'],
    peak: 262.2,
    zhr: 150,
    r: 2.6,
    speed: 35,
    radiant: [112, 33],
    drift: [0.94, -0.05],
    activity: [
      [74, 0.59, 0.81],
      [18, 0.09, 0.31],
    ],
  },
  {
    id: 'URS',
    names: ['小熊座流星雨', 'Ursids', 'こぐま座流星群'],
    peak: 270.7,
    zhr: 10,
    r: 2.8,
    speed: 33,
    radiant: [217, 76],
    drift: [0, -0.28],
    activity: [
      [10, 0.9, 0.9],
      [2, 0.08, 0.2],
    ],
  },
];

/** 距极大的太阳黄经，度，之前为负 */
const sincePeak = ({ peak }: Shower, longitude: number) => wrapAngle(longitude - peak * RAD) / RAD;

/** 某一太阳黄经（弧度）时的 ZHR */
export function zhrAt(shower: Shower, longitude: number) {
  const since = sincePeak(shower, longitude);
  const [level, total] = shower.activity.reduce(
    ([level, total], [share, rise, fall]) => [
      level + share * 10 ** (since < 0 ? rise * since : -fall * since),
      total + share,
    ],
    [0, 0],
  );
  return (shower.zhr * level) / total;
}

/** 漂移只在活动期内有意义，距极大不超过此范围，度 */
const LONGEST_DRIFT = 30;

/** 某一太阳黄经（弧度）时的辐射点，J2000 */
export function radiantAt(shower: Shower, longitude: number): Vec3 {
  const since = Math.min(LONGEST_DRIFT, Math.max(-LONGEST_DRIFT, sincePeak(shower, longitude)));
  const [ra, dec] = shower.radiant.map((value, i) => value + shower.drift[i] * since);
  return fromLonLat(ra * RAD, dec * RAD);
}

/** ZHR 低于此值时，与每晚都有的零散流星相比已不明显 */
const FAINTEST_ZHR = 1;

export interface ActiveShower {
  shower: Shower;
  zhr: number;
  /** 辐射点，J2000 */
  radiant: Vec3;
}

/** 仍在活动的流星雨，由强到弱 */
export function activeShowers(timeMs: number): ActiveShower[] {
  const longitude = solarLongitude(timeMs);
  return SHOWERS.map((shower) => ({
    shower,
    zhr: zhrAt(shower, longitude),
    radiant: radiantAt(shower, longitude),
  }))
    .filter(({ zhr }) => zhr >= FAINTEST_ZHR)
    .sort((a, b) => b.zhr - a.zhr);
}

/** 供标注、搜索与飞往；位置随日期漂移 */
export const RADIANTS: SkyObject[] = SHOWERS.map((shower) => ({
  names: shower.names,
  translations: { en: shower.names[1], ja: shower.names[2] },
  kind: '流星雨辐射点',
  magnitude: null,
  size: null,
  fov: 110 * RAD,
  sight: (timeMs) => ({
    direction: radiantAt(shower, solarLongitude(timeMs)),
    magnitude: null,
    distanceAu: null,
    angularRadius: 0,
  }),
}));

const YEAR_MS = 365.256_36 * 86_400_000;
/** 极大刚过去不久时，仍返回这一次 */
const RECENT_DEG = 10;

/** 最近一次刚过或即将到来的极大时刻，UTC 毫秒 */
export function peakTime(shower: Shower, timeMs: number) {
  const ahead = (((-sincePeak(shower, solarLongitude(timeMs)) + RECENT_DEG) % 360) + 360) % 360;
  let peak = timeMs + ((ahead - RECENT_DEG) / 360) * YEAR_MS;
  // 地球公转并不匀速，迭代几次即可收敛到数秒内
  for (let i = 0; i < 4; i++) peak -= (sincePeak(shower, solarLongitude(peak)) / 360) * YEAR_MS;
  return peak;
}
