import { RAD } from '../core/math/vec3.ts';
import type { Point } from '../core/photometry/pollution-atlas.ts';
import { curvatureRadii, distanceBetween } from '../core/terrain/geodesy.ts';
import { analyseTide, type Tide } from '../core/water/tide.ts';
import { latestFirst } from './place-cache.ts';

const MARINE = 'https://marine-api.open-meteo.com/v1/marine';
const TIMEOUT_MS = 20_000;
const DAY_MS = 86_400_000;
/** 调和分析所需的长度，见 analyseTide */
const ANALYSED_DAYS = 365;
/** 最近几天的数据还会修订 */
const SETTLED_AFTER_DAYS = 5;
/**
 * 数据按整点标注，实为该小时的平均，因此代表半点。
 * 依据：不作此改正时，四个开阔海岸的 M2 分潮都比 NOAA 验潮站早 30 分钟，见 docs/rendering.md
 */
const CENTER_MS = 1_800_000;
/** 模式的网格约 8 km，岸边的格子常算作陆地，改用附近的海 */
const SEARCH_RADII_M = [8_000, 20_000, 40_000];

interface Reply {
  latitude: number;
  longitude: number;
  hourly: { time: number[]; sea_level_height_msl: (number | null)[] };
}

const date = (timeMs: number) => new Date(timeMs).toISOString().slice(0, 10);

function around({ latitude, longitude }: Point): Point[] {
  const { meridional, primeVertical } = curvatureRadii(latitude);
  return SEARCH_RADII_M.flatMap((radiusM) =>
    Array.from({ length: 8 }, (_, i) => {
      const azimuth = (i * Math.PI) / 4;
      return {
        latitude: latitude + (radiusM * Math.cos(azimuth)) / meridional,
        longitude: longitude + (radiusM * Math.sin(azimuth)) / primeVertical / Math.cos(latitude),
      };
    }),
  );
}

async function query(points: Point[], period: Record<string, string>, signal: AbortSignal) {
  const list = (key: keyof Point) => points.map((p) => (p[key] / RAD).toFixed(3)).join();
  const parameters = new URLSearchParams({
    latitude: list('latitude'),
    longitude: list('longitude'),
    hourly: 'sea_level_height_msl',
    timeformat: 'unixtime',
    ...period,
  });
  const response = await fetch(`${MARINE}?${parameters}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (!response.ok) throw new Error(`潮位数据加载失败：${response.status}`);
  return response;
}

/** 离海岸最近、有潮位数据的一处 */
async function findSea(shore: Point, signal: AbortSignal): Promise<Point> {
  const response = await query([shore, ...around(shore)], { forecast_days: '1' }, signal);
  const [nearest] = ((await response.json()) as Reply[])
    .filter(({ hourly }) => hourly.sea_level_height_msl.some((level) => level !== null))
    .map(({ latitude, longitude }) => ({ latitude: latitude * RAD, longitude: longitude * RAD }))
    .sort((a, b) => distanceBetween(shore, a) - distanceBetween(shore, b));
  if (!nearest) throw new Error('附近的海面没有潮位数据');
  return nearest;
}

/** 由过去一年逐时的海面高度分析潮汐，此后可推算任意日期。shore 为离机位 place 最近的海面 */
export async function loadTide(
  place: Point,
  shore: Point,
  signal: AbortSignal,
  keepIn?: string,
): Promise<Tide> {
  const download = async () => {
    const endMs = Date.now() - SETTLED_AFTER_DAYS * DAY_MS;
    const period = {
      start_date: date(endMs - (ANALYSED_DAYS - 1) * DAY_MS),
      end_date: date(endMs),
    };
    return query([await findSea(shore, signal)], period, signal);
  };
  const response = await latestFirst(MARINE, place, download, keepIn);
  const { hourly } = (await response.json()) as Reply;
  return analyseTide(hourly.time[0] * 1000 + CENTER_MS, hourly.sea_level_height_msl);
}
