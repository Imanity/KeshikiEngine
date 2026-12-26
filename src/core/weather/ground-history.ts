import { smoothstep } from '../math/smoothstep.ts';
import { type ForecastReply, PRECIPITATION_FIELDS, SNOW_CM_PER_MM } from './forecast.ts';

const HOUR_MS = 3_600_000;

/** 推算地面干湿与新雪所需的逐时数据 */
export const GROUND_FIELDS = [
  ...PRECIPITATION_FIELDS,
  'temperature_2m',
  'freezing_level_height',
  'et0_fao_evapotranspiration',
];

/** 某个整点的数据；降水是此前一小时的累计，按水量计，mm */
interface GroundHour {
  rainMm: number;
  snowMm: number;
  /** 零度层的海拔；没有给出时为 null */
  freezingM: number | null;
  /** 预报格点处离地 2 m 的气温 */
  temperatureC: number;
}

/** 此前一个月至预报末尾的地面天气 */
export interface GroundHistory {
  startMs: number;
  /** 预报格点的平均海拔，米 */
  groundM: number;
  hours: GroundHour[];
  /** 各整点潮湿的地面所占的比例，0–1 */
  wetness: number[];
}

/**
 * 地表能存的水，mm，示意：铺装的路面更少，干得更快；松软的泥土更多，可以湿上几天。
 * 潮湿的比例按（存水 / 上限）^⅔ 计，也只有这部分在蒸发，Deardorff 1978。
 */
const CAPACITY_MM = 1;

/** 蒸发一段时间之后剩下的水：dS/dt = −E (S/C)^⅔ 的解 */
const dried = (waterMm: number, evaporationMm: number) =>
  CAPACITY_MM *
  Math.max(0, Math.cbrt(waterMm / CAPACITY_MM) - evaporationMm / (3 * CAPACITY_MM)) ** 3;

/** 地面存有这么多水时，潮湿的比例 */
const wetnessOfWater = (waterMm: number) =>
  (Math.min(CAPACITY_MM, waterMm) / CAPACITY_MM) ** (2 / 3);

/** 干燥的地面淋了一小时这样的雨之后，潮湿的比例，0–1 */
export const wetnessAfterHour = (rainMmH: number) => wetnessOfWater(rainMmH);

/** 从全干开始逐时累计；一个月的开头是否潮湿，早已不影响结果 */
function wetnessOver(hours: GroundHour[], evaporationMm: number[]) {
  let waterMm = 0;
  return hours.map(({ rainMm }, i) => {
    waterMm = dried(Math.min(CAPACITY_MM, waterMm + rainMm), evaporationMm[i]);
    return wetnessOfWater(waterMm);
  });
}

export function parseGroundHistory({ elevation, hourly }: ForecastReply): GroundHistory {
  const end = hourly.time.findIndex((_, i) =>
    [...PRECIPITATION_FIELDS, 'temperature_2m'].some((id) => hourly[id][i] === null),
  );
  const times = hourly.time.slice(0, end < 0 ? undefined : end);
  if (times.length < 2) throw new Error('没有逐时的降水');
  const hours = times.map((_, i): GroundHour => {
    const [rain, showers, snow] = PRECIPITATION_FIELDS.map((id) => hourly[id][i] ?? 0);
    return {
      rainMm: rain + showers,
      snowMm: snow / SNOW_CM_PER_MM,
      freezingM: hourly.freezing_level_height[i],
      temperatureC: hourly.temperature_2m[i] ?? 0,
    };
  });
  const evaporationMm = times.map((_, i) => hourly.et0_fao_evapotranspiration[i] ?? 0);
  return {
    startMs: times[0] * 1000,
    groundM: Math.max(0, elevation ?? 0),
    hours,
    wetness: wetnessOver(hours, evaporationMm),
  };
}

/** 某一时刻潮湿的地面所占的比例，0–1；没有数据时为 0 */
export function wetnessAt({ startMs, wetness }: GroundHistory, timeMs: number) {
  const position = (timeMs - startMs) / HOUR_MS;
  if (position < 0 || position > wetness.length - 1) return 0;
  const i = Math.min(wetness.length - 2, Math.floor(position));
  return wetness[i] + (position - i) * (wetness[i + 1] - wetness[i]);
}

/** 新雪逐个海拔计算，由海平面起，每隔 stepM 一项 */
export const FRESH_SNOW = { rows: 60, stepM: 150 };

/** 雪下到零度层以下 200–400 米处化成雨，瑞士气象局 */
const MELTING_M = [200, 400] as const;
/** 气温每高 1 °C，一小时融化的雪，mm。Braithwaite 2008 由 66 条冰川推得平均每天 3.5–4.6 mm */
const MELT_MM = 4 / 24;
/** 标准大气的气温随海拔递减，°C/m */
const LAPSE = 0.0065;

/** 此时的降水在某一海拔有多少成雪；须与预报在格点处所报的雨或雪一致 */
function snowShareAt({ rainMm, snowMm, freezingM }: GroundHour, groundM: number) {
  if (freezingM === null) return () => snowMm / (rainMm + snowMm);
  const [solid, melted] = MELTING_M;
  let levelM = freezingM;
  if (rainMm === 0) levelM = Math.min(levelM, groundM + solid);
  if (snowMm === 0) levelM = Math.max(levelM, groundM + melted);
  return (elevationM: number) => 1 - smoothstep(solid, melted, levelM - elevationM);
}

/** sinceMs 之后落下而尚未融化的雪在各海拔的厚度，cm；没有新雪时为 null */
export function freshSnowDepths(
  { startMs, groundM, hours }: GroundHistory,
  sinceMs: number,
  timeMs: number,
): number[] | null {
  const waterMm = new Array<number>(FRESH_SNOW.rows).fill(0);
  const from = Math.max(1, Math.floor((sinceMs - startMs) / HOUR_MS) + 1);
  for (let i = from; i < hours.length; i++) {
    const endMs = startMs + i * HOUR_MS;
    // 这一小时有多少在所求的时段内
    const share = (Math.min(timeMs, endMs) - Math.max(sinceMs, endMs - HOUR_MS)) / HOUR_MS;
    if (share <= 0) break;
    const hour = hours[i];
    const fallenMm = hour.rainMm + hour.snowMm;
    const snowShare = snowShareAt(hour, groundM);
    for (let row = 0; row < waterMm.length; row++) {
      const elevationM = row * FRESH_SNOW.stepM;
      if (fallenMm > 0) waterMm[row] += share * fallenMm * snowShare(elevationM);
      const warmth = hour.temperatureC - LAPSE * (elevationM - groundM);
      waterMm[row] = Math.max(0, waterMm[row] - share * MELT_MM * Math.max(0, warmth));
    }
  }
  return waterMm.some((water) => water > 0) ? waterMm.map((water) => water * SNOW_CM_PER_MM) : null;
}

/** 原有的新雪之上，各处再落一小时的雪；depthsCm 为 null 时原先没有新雪 */
export const withSnowfall = (depthsCm: number[] | null, snowCmH: number) =>
  (depthsCm ?? new Array<number>(FRESH_SNOW.rows).fill(0)).map((depth) => depth + snowCmH);

/** 新雪的密度，kg/m³ */
const DENSITY = 100 / SNOW_CM_PER_MM;
/**
 * 雪薄时盖不住地面的起伏与草木。Niu 与 Yang 2007 式 (4)：
 * f = tanh(h / (2.5 z₀ (ρ/100)^1.6))，地面的粗糙长度 z₀ 取 1 cm。
 */
const COVERING_CM = 2.5 * (DENSITY / 100) ** 1.6;

/** 这么厚的雪覆盖地面的比例，0–1 */
export const coverOf = (depthCm: number) => Math.tanh(depthCm / COVERING_CM);

/** 新雪盖住一半地面的最低海拔，米；到处都不足一半时为 null */
export function freshSnowLine(depthsCm: number[]) {
  const row = depthsCm.findIndex((depth) => coverOf(depth) >= 0.5);
  if (row <= 0) return row < 0 ? null : 0;
  const [below, above] = [coverOf(depthsCm[row - 1]), coverOf(depthsCm[row])];
  return (row - 1 + (0.5 - below) / (above - below)) * FRESH_SNOW.stepM;
}
