import type { Vec3 } from '../math/vec3.ts';

const HOUR_MS = 3_600_000;

/** 位移或风，东、北分量 */
type Horizontal = [east: number, north: number];

export interface Weather {
  /** 低、中、高云的云量，0–1 */
  cover: Vec3;
  /** 各层云自预报起点以来随风移动的距离，km */
  drift: [Horizontal, Horizontal, Horizontal];
  /** 离地 10 m 的风，m/s，指向吹去的方向 */
  wind: Horizontal | null;
  visibilityM: number | null;
  /** 气溶胶在 550 nm 的光学厚度；预报只有五天左右，之后为 null */
  aerosolDepth: number | null;
}

/** 逐时预报 */
export interface Forecast {
  startMs: number;
  hours: Weather[];
  /** 下载的时间；没有网络时可能是几天前 */
  loadedAtMs: number;
}

type Series = (number | null)[];

/** Open-Meteo 的逐时数据；时间为 UTC 秒，风向为来向，风速 m/s */
export interface ForecastReply {
  hourly: { time: number[] } & Record<string, Series>;
}

/** 代表各层云移动的等压面 */
export const WIND_LEVELS = ['850hPa', '500hPa', '300hPa'];
/** 吹动水面的风 */
export const SURFACE_WIND_FIELDS = ['wind_speed_10m', 'wind_direction_10m'];
export const COVER_FIELDS = ['cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high'];

const KM_PER_HOUR = 3.6;

/** 风速与来向 → 指向吹去方向的矢量 */
function windVector(speed: number, fromDegrees: number): Horizontal {
  const toward = ((fromDegrees + 180) * Math.PI) / 180;
  return [speed * Math.sin(toward), speed * Math.cos(toward)];
}

/** 解析预报；末尾缺少云量的几小时舍去。空气质量取自另一接口，可以缺失。 */
export function parseForecast(
  weather: ForecastReply,
  air: ForecastReply | null,
  loadedAtMs: number,
): Forecast {
  const { hourly } = weather;
  const end = hourly.time.findIndex((_, i) => COVER_FIELDS.some((id) => hourly[id][i] === null));
  const times = hourly.time.slice(0, end < 0 ? undefined : end);
  if (times.length === 0) throw new Error('预报中没有云量');
  const depths = new Map(air?.hourly.time.map((t, i) => [t, air.hourly.aerosol_optical_depth[i]]));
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
    return {
      cover: COVER_FIELDS.map((id) => (hourly[id][i] ?? 0) / 100) as Vec3,
      drift,
      wind: speed === null || from === null ? null : windVector(speed, from),
      visibilityM: hourly.visibility[i],
      aerosolDepth: depths.get(time) ?? null,
    };
  });
  return { startMs: times[0] * 1000, hours, loadedAtMs };
}

/** 各层随机重叠时的总云量 */
export const totalCover = (cover: Vec3) => 1 - cover.reduce((clear, c) => clear * (1 - c), 1);

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixKnown = (a: number | null, b: number | null, t: number) =>
  a === null || b === null ? null : mix(a, b, t);

export const isForecast = ({ startMs, hours }: Forecast, timeMs: number) =>
  timeMs >= startMs && timeMs <= startMs + (hours.length - 1) * HOUR_MS;

/** 某一时刻的天气，逐时数据之间线性插值；超出预报范围时为 null。 */
export function weatherAt(forecast: Forecast, timeMs: number): Weather | null {
  if (!isForecast(forecast, timeMs)) return null;
  const { startMs, hours } = forecast;
  const position = (timeMs - startMs) / HOUR_MS;
  const index = Math.min(hours.length - 2, Math.floor(position));
  const [from, to, t] = [hours[index], hours[index + 1], position - index];
  return {
    cover: from.cover.map((c, i) => mix(c, to.cover[i], t)) as Vec3,
    drift: from.drift.map((d, i) =>
      d.map((v, axis) => mix(v, to.drift[i][axis], t)),
    ) as Weather['drift'],
    wind: from.wind &&
      to.wind && [mix(from.wind[0], to.wind[0], t), mix(from.wind[1], to.wind[1], t)],
    visibilityM: mixKnown(from.visibilityM, to.visibilityM, t),
    aerosolDepth: mixKnown(from.aerosolDepth, to.aerosolDepth, t),
  };
}
