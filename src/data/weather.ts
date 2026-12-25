import { RAD } from '../core/math/vec3.ts';
import type { Point } from '../core/photometry/pollution-atlas.ts';
import type { PastCover } from '../core/weather/climate.ts';
import {
  COVER_FIELDS,
  type Forecast,
  type ForecastReply,
  HEIGHT_FIELDS,
  PRECIPITATION_FIELDS,
  parseForecast,
  SURFACE_WIND_FIELDS,
  WIND_LEVELS,
} from '../core/weather/forecast.ts';
import { GROUND_FIELDS, parseGroundHistory } from '../core/weather/ground-history.ts';
import { latestFirst, loadedAtMs } from './place-cache.ts';

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const AIR_QUALITY = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
const TIMEOUT_MS = 20_000;
const DAY_MS = 86_400_000;

const date = (timeMs: number) => new Date(timeMs).toISOString().slice(0, 10);

async function request(
  url: string,
  point: Point,
  parameters: Record<string, string>,
  signal: AbortSignal,
  keepIn?: string,
): Promise<Response> {
  const query = new URLSearchParams({ timezone: 'GMT', timeformat: 'unixtime', ...parameters });
  const key = `${url}?${query}`;
  // 约 1 km，远细于预报网格
  query.set('latitude', (point.latitude / RAD).toFixed(2));
  query.set('longitude', (point.longitude / RAD).toFixed(2));
  const download = async () => {
    const response = await fetch(`${url}?${query}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    if (!response.ok) throw new Error(`天气数据加载失败：${response.status}`);
    return response;
  };
  return latestFirst(key, point, download, keepIn);
}

/** 前两天至后 16 天的逐时预报。气溶胶与地面的天气不可用时仍返回其余部分；没有网络时使用随机位保存的。 */
export async function loadForecast(
  point: Point,
  signal: AbortSignal,
  keepIn?: string,
): Promise<Forecast> {
  const wind = WIND_LEVELS.flatMap((level) => [`wind_speed_${level}`, `wind_direction_${level}`]);
  const optional = (what: string) => (error: unknown) => {
    if (!signal.aborted) console.warn(`${what}未能载入`, error);
    return null;
  };
  const [weather, air, ground] = await Promise.all([
    request(
      FORECAST,
      point,
      {
        hourly: [
          ...COVER_FIELDS,
          'visibility',
          'weather_code',
          ...PRECIPITATION_FIELDS,
          ...SURFACE_WIND_FIELDS,
          ...wind,
          ...HEIGHT_FIELDS,
        ].join(),
        // 不按地形调整，回复中的海拔才是模式格点的；据以判断哪些等压面在地下
        elevation: 'nan',
        wind_speed_unit: 'ms',
        past_days: '2',
        forecast_days: '16',
      },
      signal,
      keepIn,
    ),
    request(
      AIR_QUALITY,
      point,
      { hourly: 'aerosol_optical_depth', past_days: '2', forecast_days: '7' },
      signal,
      keepIn,
    )
      .then((response) => response.json() as Promise<ForecastReply>)
      .catch(optional('气溶胶预报')),
    request(
      FORECAST,
      point,
      {
        hourly: GROUND_FIELDS.join(),
        elevation: 'nan',
        // 积雪的影像最多已是一个半月前的，多数在一个月以内；再长则用量成倍增加
        past_days: '31',
        forecast_days: '16',
      },
      signal,
      keepIn,
    )
      .then(async (response) => parseGroundHistory((await response.json()) as ForecastReply))
      .catch(optional('地面的天气')),
  ]);
  const forecast = parseForecast((await weather.json()) as ForecastReply, air, loadedAtMs(weather));
  return { ...forecast, ground };
}

/** 各年同一时段的逐时总云量。分年请求只需约 1 秒，整段请求则要 10 秒。 */
export const loadPastCover = (
  point: Point,
  centers: number[],
  days: number,
  signal: AbortSignal,
): Promise<PastCover> =>
  Promise.all(
    centers.map(async (center) => {
      const parameters = {
        start_date: date(center - days * DAY_MS),
        end_date: date(center + days * DAY_MS),
        hourly: 'cloud_cover',
        models: 'era5',
      };
      const response = await request(ARCHIVE, point, parameters, signal);
      const { hourly } = (await response.json()) as { hourly: { cloud_cover: PastCover[number] } };
      return hourly.cloud_cover;
    }),
  );
