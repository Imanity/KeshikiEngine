import { toMercator } from '../core/terrain/mercator.ts';
import { keptFirst } from './place-cache.ts';

const TILES = 'https://tiles.mapterhorn.com';
const TIMEOUT_MS = 20_000;
/** 全球数据只到 12 级；有更细的一级，说明当地用的是各国自己测量的数据 */
const NATIONAL_ZOOM = 13;

export const elevationTileUrl = (zoom: number, x: number, y: number) =>
  `${TILES}/${zoom}/${x}/${y}.webp`;

/** 公海没有瓦片，答复为 404 */
export async function requestElevations(url: string, method = 'GET') {
  const response = await fetch(url, { method, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok && response.status !== 404) throw new Error(`${response.status} ${url}`);
  // 内容也在这里读完，中途断开才会重试
  return new Response(await response.blob(), { status: response.status });
}

/**
 * 此处的高程是否混有楼高：全球数据（Copernicus GLO-30）测的是地表，
 * 各国自己的数据多由激光雷达测得，是去掉了楼与树的地面。
 */
export async function includesBuildings(latitude: number, longitude: number, keepIn?: string) {
  const [x, y] = toMercator(latitude, longitude).map((v) => Math.floor(v * 2 ** NATIONAL_ZOOM));
  const url = elevationTileUrl(NATIONAL_ZOOM, x, y);
  const response = await keptFirst(url, () => requestElevations(url, 'HEAD'), keepIn);
  return !response.ok;
}
