import type { Point } from '../core/photometry/pollution-atlas.ts';
import {
  parseSwell,
  SWELL_FIELDS,
  type SwellForecast,
  type SwellReply,
} from '../core/water/swell.ts';
import { MARINE, queryMarine } from './marine.ts';
import { latestFirst } from './place-cache.ts';

/**
 * 前两天至后约 11 天的逐时涌浪；离机位最近的海面没有数据时为 null，例如在河口之内。
 * shore 为离机位 place 最近的海面
 */
export async function loadSwell(
  place: Point,
  shore: Point,
  signal: AbortSignal,
  keepIn?: string,
): Promise<SwellForecast | null> {
  const parameters = { hourly: SWELL_FIELDS.join(), past_days: '2', forecast_days: '16' };
  const download = () => queryMarine([shore], parameters, signal);
  const response = await latestFirst(`${MARINE}?swell`, place, download, keepIn);
  return parseSwell((await response.json()) as SwellReply);
}
