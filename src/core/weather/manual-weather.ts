import type { Vec3 } from '../math/vec3.ts';
import { extinctionOf, hazeDepth } from '../photometry/atmosphere.ts';
import { OBSCURED_M, type Weather, windVector } from './forecast.ts';
import {
  CLOUD_EXTINCTION,
  FOG_VISIBILITY_M,
  LOWEST_M,
  type LowCloud,
  NEGLIGIBLE_COVER,
} from './low-cloud.ts';

/** 手动设置的天气。它不随时间变化，云也停在原处，便于比较不同时刻的光线 */
export interface WeatherSettings {
  /** 低、中、高云的云量，0–1 */
  cover: Vec3;
  /** 低云的底与顶的海拔，米；起雾时雾由地面直到云顶，此外没有低云时不起作用 */
  lowCloudM: [base: number, top: number];
  rainMmH: number;
  snowCmH: number;
  /** 低于 5 km 为雾或轻雾，此外由颗粒物的多少决定 */
  visibilityM: number;
  /** 离地 10 m 的风 */
  windMps: number;
  /** 风的来向，由北向东，度 */
  windFromDeg: number;
}

/** 航空天气报告在能见度低于 5 km 时报雾或轻雾。此时云雾一直接到地面，低云量不起作用 */
export const isMisty = ({ visibilityM }: Pick<WeatherSettings, 'visibilityM'>) =>
  visibilityM < OBSCURED_M;

function lowCloudFrom({ cover, lowCloudM, visibilityM }: WeatherSettings): LowCloud | null {
  const [baseM, topM] = lowCloudM;
  if (isMisty({ visibilityM }))
    return { baseM: LOWEST_M, topM, extinction: extinctionOf(visibilityM), fog: 1 };
  if (cover[0] < NEGLIGIBLE_COVER) return null;
  return { baseM, topM, extinction: CLOUD_EXTINCTION, fog: 0 };
}

/** 换成与预报相同的形式 */
export function weatherFrom(settings: WeatherSettings): Weather {
  const { cover, rainMmH, snowCmH, visibilityM, windMps, windFromDeg } = settings;
  const [low, mid, high] = cover;
  const misty = isMisty(settings);
  return {
    groundM: null,
    cover: [misty ? 1 : low, mid, high],
    lowCloud: lowCloudFrom(settings),
    drift: [
      [0, 0],
      [0, 0],
      [0, 0],
    ],
    wind: windVector(windMps, windFromDeg),
    humidity: visibilityM < FOG_VISIBILITY_M ? 1 : null,
    visibilityM,
    rainMmH,
    snowCmH,
    aerosolDepth: misty ? null : hazeDepth(visibilityM),
    dustShare: 0,
  };
}
