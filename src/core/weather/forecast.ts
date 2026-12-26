import type { Vec3 } from '../math/vec3.ts';
import type { GroundHistory } from './ground-history.ts';
import { FOG_HUMIDITY, inferLowCloud, type LowCloud, NEGLIGIBLE_COVER } from './low-cloud.ts';
import { type Span, thunderSpans } from './thunder.ts';

const HOUR_MS = 3_600_000;

/** 位移或风，东、北分量 */
type Horizontal = [east: number, north: number];

export interface Weather {
  /**
   * 预报格点的平均海拔，米。能见度、雨雪与气溶胶都对应这里，机位可能高出很多。
   * 手动设置的天气对应机位处，为 null。
   */
  groundM: number | null;
  /** 低、中、高云的云量，0–1 */
  cover: Vec3;
  /** 低云的高度；没有低云，或无从推断时为 null */
  lowCloud: LowCloud | null;
  /** 各层云自预报起点以来随风移动的距离，km */
  drift: [Horizontal, Horizontal, Horizontal];
  /** 离地 10 m 的风，m/s，指向吹去的方向 */
  wind: Horizontal | null;
  /** 近地面的相对湿度，0–1 */
  humidity: number | null;
  /** 没有预报，或预报与湿度等矛盾而不采用时为 null */
  visibilityM: number | null;
  /** 雨量，含阵雨，mm/h */
  rainMmH: number | null;
  /** 新雪的厚度，cm/h */
  snowCmH: number | null;
  /** 格点地面以上气溶胶在 550 nm 的光学厚度；预报只有五天左右，之后为 null */
  aerosolDepth: number | null;
  /** 其中沙尘的份额，0–1；没有数据时为 0 */
  dustShare: number;
}

/** 逐时预报 */
export interface Forecast {
  startMs: number;
  /** 各整点的天气；雨雪是此前一小时的累计 */
  hours: Weather[];
  /** 可能有雷暴的时段 */
  thunder: Span[];
  /** 据以推算地面干湿与新雪；未能载入时为 null */
  ground: GroundHistory | null;
  /** 下载的时间；没有网络时可能是几天前 */
  loadedAtMs: number;
}

type Series = (number | null)[];

/** Open-Meteo 的逐时数据；时间为 UTC 秒，风向为来向，风速 m/s */
export interface ForecastReply {
  /** 预报格点的平均海拔，米 */
  elevation?: number;
  hourly: { time: number[] } & Record<string, Series>;
}

/** 代表各层云移动的等压面 */
export const WIND_LEVELS = ['850hPa', '500hPa', '300hPa'];
/** 吹动水面的风 */
export const SURFACE_WIND_FIELDS = ['wind_speed_10m', 'wind_direction_10m'];
export const COVER_FIELDS = ['cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high'];
export const PRECIPITATION_FIELDS = ['rain', 'showers', 'snowfall'];
/** 据以推断低云高度的等压面，由海平面到约 5.6 km；其余只是补足判断雾所需的湿度 */
const CLOUD_LEVELS = [1000, 975, 950, 925, 900, 850, 800, 700, 600, 500].map((p) => `${p}hPa`);
export const HEIGHT_FIELDS = [
  'relative_humidity_2m',
  ...CLOUD_LEVELS.flatMap((level) => [`cloud_cover_${level}`, `geopotential_height_${level}`]),
];

const KM_PER_HOUR = 3.6;
/** Open-Meteo 折算新雪厚度的比例：7 cm 雪合 10 mm 水 */
export const SNOW_CM_PER_MM = 0.7;
/** 雨雪达到这个强度，便处处都在下，mm/h；经验值 */
const STEADY_MM_H = 0.5;

/** 气溶胶的光学厚度，近地面的沙尘与细颗粒物的浓度，µg/m³ */
export const AIR_FIELDS = ['aerosol_optical_depth', 'dust', 'pm2_5'];
/** 模式的沙尘中直径 2.5 µm 以下的份额，约数：沙漠中 0.05–0.15 */
const FINE_DUST = 0.1;
/**
 * 同样的浓度，近地面的其他颗粒物相当于多少沙尘。模式不给出沙尘的光学厚度，只能由近地面的浓度推算；
 * 沙尘常飘在更高处，因此以 AERONET 22 站的粗颗粒比例标定，见 docs/rendering.md。
 */
const OTHER_WEIGHT = 2;

function dustShareOf(dust: number | null, fine: number | null) {
  if (!dust || fine === null) return 0;
  return dust / (dust + OTHER_WEIGHT * Math.max(0, fine - FINE_DUST * dust));
}

/** 风速与来向 → 指向吹去方向的矢量 */
export function windVector(speed: number, fromDegrees: number): Horizontal {
  const toward = ((fromDegrees + 180) * Math.PI) / 180;
  return [speed * Math.sin(toward), speed * Math.cos(toward)];
}

function humidityAt({ hourly }: ForecastReply, i: number) {
  const percent = hourly.relative_humidity_2m?.[i] ?? null;
  return percent === null ? null : percent / 100;
}

/** 能见度降到这个数，总有雾、雨雪或颗粒物可以归因：航空天气报告以此为限，WMO-No. 782 */
export const OBSCURED_M = 5000;
/** 细颗粒物达到这个浓度才足以成霾，µg/m³，QX/T 113-2010 */
const HAZY_PM2_5 = 75;

/**
 * 某一小时的能见度。不同的量可能取自不同的模式：山地常有一个模式报浓雾，
 * 另一个模式的湿度却只有六成。低能见度找不到原因时不采用，否则晴天也画成一片灰。
 */
function visibilityAt(reply: ForecastReply, fine: number | null, i: number) {
  const { hourly } = reply;
  const visibilityM = hourly.visibility[i];
  const humidity = humidityAt(reply, i);
  if (visibilityM === null || visibilityM >= OBSCURED_M || humidity === null) return visibilityM;
  const explained =
    humidity >= FOG_HUMIDITY ||
    PRECIPITATION_FIELDS.some((id) => (hourly[id][i] ?? 0) > 0) ||
    (fine ?? 0) >= HAZY_PM2_5;
  return explained ? visibilityM : null;
}

/** 某一小时的低云高度 */
function lowCloudAt(reply: ForecastReply, groundM: number, i: number) {
  const { hourly } = reply;
  const levels = CLOUD_LEVELS.flatMap((level) => {
    const [cover, heightM] = ['cloud_cover', 'geopotential_height'].map(
      (id) => hourly[`${id}_${level}`]?.[i] ?? null,
    );
    return cover === null || heightM === null ? [] : [{ cover: cover / 100, heightM }];
  });
  return inferLowCloud((hourly.cloud_cover_low[i] ?? 0) / 100, levels, {
    elevationM: groundM,
    visibilityM: hourly.visibility[i],
    humidity: humidityAt(reply, i),
  });
}

/** 解析预报；末尾缺少云量的几小时舍去。空气质量取自另一接口，可以缺失。地面的天气另行载入。 */
export function parseForecast(
  weather: ForecastReply,
  air: ForecastReply | null,
  loadedAtMs: number,
): Forecast {
  const { hourly } = weather;
  // 海上的格点可能略低于海平面
  const groundM = Math.max(0, weather.elevation ?? 0);
  const end = hourly.time.findIndex((_, i) => COVER_FIELDS.some((id) => hourly[id][i] === null));
  const times = hourly.time.slice(0, end < 0 ? undefined : end);
  if (times.length === 0) throw new Error('预报中没有云量');
  const particles = new Map(
    air?.hourly.time.map((t, i) => {
      const [depth, dust, fine] = AIR_FIELDS.map((id) => air.hourly[id][i]);
      return [t, { depth, fine, dustShare: dustShareOf(dust, fine) }];
    }),
  );
  const position: Weather['drift'] = [
    [0, 0],
    [0, 0],
    [0, 0],
  ];
  const hours = times.map((time, i): Weather => {
    const drift = position.map(([east, north]) => [east, north]) as Weather['drift'];
    WIND_LEVELS.forEach((level, layer) => {
      const speed = hourly[`wind_speed_${level}`][i] ?? 0;
      const [east, north] = windVector(speed, hourly[`wind_direction_${level}`][i] ?? 0);
      position[layer][0] += east * KM_PER_HOUR;
      position[layer][1] += north * KM_PER_HOUR;
    });
    const [speed, from] = SURFACE_WIND_FIELDS.map((id) => hourly[id][i]);
    const [rain, showers, snow] = PRECIPITATION_FIELDS.map((id) => hourly[id][i]);
    return {
      groundM,
      cover: COVER_FIELDS.map((id) => (hourly[id][i] ?? 0) / 100) as Vec3,
      lowCloud: lowCloudAt(weather, groundM, i),
      drift,
      wind: speed === null || from === null ? null : windVector(speed, from),
      humidity: humidityAt(weather, i),
      visibilityM: visibilityAt(weather, particles.get(time)?.fine ?? null, i),
      rainMmH: rain === null || showers === null ? null : rain + showers,
      snowCmH: snow,
      aerosolDepth: particles.get(time)?.depth ?? null,
      dustShare: particles.get(time)?.dustShare ?? 0,
    };
  });
  const startMs = times[0] * 1000;
  const thunder = thunderSpans(startMs, hourly.weather_code.slice(0, times.length));
  return { startMs, hours, thunder, ground: null, loadedAtMs };
}

/** 各层随机重叠时的总云量 */
export const totalCover = (cover: Vec3) => 1 - cover.reduce((clear, c) => clear * (1 - c), 1);

/** 雨雪有多稠密，0–1：没有时为 0，零星时介于其间 */
export const downfall = ({ rainMmH, snowCmH }: Pick<Weather, 'rainMmH' | 'snowCmH'>) =>
  Math.min(1, ((rainMmH ?? 0) + (snowCmH ?? 0) / SNOW_CM_PER_MM) / STEADY_MM_H);

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixKnown = (a: number | null, b: number | null, t: number) =>
  a === null || b === null ? null : mix(a, b, t);

export const isForecast = ({ startMs, hours }: Forecast, timeMs: number) =>
  timeMs >= startMs && timeMs <= startMs + (hours.length - 1) * HOUR_MS;

/** 前后两个整点，以及其间的位置，0–1 */
function around(hours: Weather[], position: number) {
  const within = Math.min(hours.length - 1, position);
  const index = Math.min(hours.length - 2, Math.floor(within));
  return [hours[index], hours[index + 1], within - index] as const;
}

const hasLowCloud = ({ cover }: Weather) => cover[0] >= NEGLIGIBLE_COVER;

/** 预报有低云，各等压面上却没有相应的云：高度不明 */
export const isHeightUnknown = (weather: Weather) =>
  hasLowCloud(weather) && weather.lowCloud === null;

/** 前后两小时都知道时插值；只知道其一时，取有低云的或较近的一小时 */
function lowCloudBetween(from: Weather, to: Weather, t: number): LowCloud | null {
  const [a, b] = [from.lowCloud, to.lowCloud];
  if (a && b)
    return {
      baseM: mix(a.baseM, b.baseM, t),
      topM: mix(a.topM, b.topM, t),
      extinction: mix(a.extinction, b.extinction, t),
      fog: mix(a.fog, b.fog, t),
    };
  // 一侧几乎无云时，云量渐变已足够平滑，高度不必改变
  if (!hasLowCloud(from)) return b;
  if (!hasLowCloud(to)) return a;
  return t < 0.5 ? a : b;
}

/** 某一时刻的天气，逐时数据之间线性插值；超出预报范围时为 null。 */
export function weatherAt(forecast: Forecast, timeMs: number): Weather | null {
  if (!isForecast(forecast, timeMs)) return null;
  const { startMs, hours } = forecast;
  const position = (timeMs - startMs) / HOUR_MS;
  const [from, to, t] = around(hours, position);
  // 一小时的累计代表这一小时的中点，比整点早半小时
  const [fallen, falling, s] = around(hours, position + 0.5);
  return {
    groundM: from.groundM,
    cover: from.cover.map((c, i) => mix(c, to.cover[i], t)) as Vec3,
    lowCloud: lowCloudBetween(from, to, t),
    drift: from.drift.map((d, i) =>
      d.map((v, axis) => mix(v, to.drift[i][axis], t)),
    ) as Weather['drift'],
    wind: from.wind &&
      to.wind && [mix(from.wind[0], to.wind[0], t), mix(from.wind[1], to.wind[1], t)],
    humidity: mixKnown(from.humidity, to.humidity, t),
    visibilityM: mixKnown(from.visibilityM, to.visibilityM, t),
    rainMmH: mixKnown(fallen.rainMmH, falling.rainMmH, s),
    snowCmH: mixKnown(fallen.snowCmH, falling.snowCmH, s),
    aerosolDepth: mixKnown(from.aerosolDepth, to.aerosolDepth, t),
    dustShare: mix(from.dustShare, to.dustShare, t),
  };
}
