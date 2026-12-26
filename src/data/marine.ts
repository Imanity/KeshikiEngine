import { RAD } from '../core/math/vec3.ts';
import type { Point } from '../core/photometry/pollution-atlas.ts';

export const MARINE = 'https://marine-api.open-meteo.com/v1/marine';
const TIMEOUT_MS = 20_000;

/** 向 Open-Meteo 查询几处海面的逐时数据；只有一处时回复为单个对象，否则为数组 */
export async function queryMarine(
  points: Point[],
  parameters: Record<string, string>,
  signal: AbortSignal,
) {
  const list = (key: keyof Point) => points.map((p) => (p[key] / RAD).toFixed(3)).join();
  const query = new URLSearchParams({
    latitude: list('latitude'),
    longitude: list('longitude'),
    timeformat: 'unixtime',
    ...parameters,
  });
  const response = await fetch(`${MARINE}?${query}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (!response.ok) throw new Error(`海洋数据加载失败：${response.status}`);
  return response;
}
