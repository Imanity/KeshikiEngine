import { smoothstep } from '../math/smoothstep.ts';
import type { Vec3 } from '../math/vec3.ts';
import { downfall, type Weather } from './forecast.ts';
import { type LowCloud, standingOf } from './low-cloud.ts';

/**
 * 三层云。云底海拔取预报分层（低于 3 km、3–8 km、高于 8 km）内的典型高度；
 * 高海拔机位可能已高于低云，此时云底至少高出地面 clearanceKm。
 * 光学厚度为典型值：层积云约 10，高积云次之，卷云小于 1。预报不含这一项，因此是示意。
 */
const LAYERS = [
  { altitudeKm: 1.5, clearanceKm: 0.8, opticalDepth: 12 },
  { altitudeKm: 4.5, clearanceKm: 1.5, opticalDepth: 6 },
  { altitudeKm: 9, clearanceKm: 3, opticalDepth: 0.8 },
];

/** 低、中、高云 */
export const CLOUD_OPTICAL_DEPTH = LAYERS.map(({ opticalDepth }) => opticalDepth) as Vec3;

/**
 * 雨雪稠密时低云与中云加厚到的倍数，示意。国际卫星云气候计划（ISCCP）以光学厚度 23
 * 区分层积云、高层云与雨层云，乘此倍数后低云为 30。
 */
const RAIN_THICKENING = 2.5;

/** 各层云的光学厚度；falling 为雨雪的稠密程度，0–1 */
export function cloudDepths(falling: number): Vec3 {
  const [low, mid, high] = CLOUD_OPTICAL_DEPTH;
  const thicker = 1 + (RAIN_THICKENING - 1) * falling;
  return [low * thicker, mid * thicker, high];
}

/** 各层云底高出机位的距离，km */
export const cloudRises = (elevationM: number) =>
  LAYERS.map(({ altitudeKm, clearanceKm }) =>
    Math.max(clearanceKm, altitudeKm - elevationM / 1000),
  ) as Vec3;

/** 身在云中时，头顶的云从眼前开始；取一个很小的高度，免得除以零，km */
const TOUCHING_KM = 0.01;

/**
 * 某处在云的高度上，不等于正好有云：云量在此范围内时，由不受影响逐渐变为完全没入云中。
 * 只按云量透过时，九成的云也挡不住远山。地面的雾则处处都有。
 */
const IMMERSION = [0.3, 0.9] as const;

/** 低云的位置，高度相对眼睛，米 */
export interface Slab extends LowCloud {
  /** 俯视时为云量；在云下或云中时，为没入云中的程度 */
  cover: number;
}

/** 从机位看去的云 */
export interface CloudView {
  /** 头顶的低、中、高云量，0–1；在低云之上时，低云不再遮住天空 */
  cover: Vec3;
  /** 各层云底高出眼睛的距离，km */
  rises: Vec3;
  /** 头顶各层云的光学厚度；在低云之上时，第一项为脚下整层低云的 */
  depths: Vec3;
  /** 高度已知的低云；没有低云，或高度不明时为 null */
  slab: Slab | null;
  /** 机位处雨雪的稠密程度，0–1 */
  falling: number;
}

/**
 * 预报的能见度与雨雪都对应模式的地面。机位在低云之中时，能见度由云决定；
 * 在低云之上时，地面的雾与低云落下的雨雪都在脚下，只剩中云落下的。
 */
export function weatherAround(weather: Weather, elevationM: number): Weather {
  const { lowCloud, cover, rainMmH, snowCmH } = weather;
  const standing = lowCloud && standingOf(lowCloud, elevationM);
  if (!standing || standing === 'below') return weather;
  if (standing === 'inside') return { ...weather, visibilityM: null };
  const share = cover[1];
  return {
    ...weather,
    visibilityM: null,
    rainMmH: rainMmH && rainMmH * share,
    snowCmH: snowCmH && snowCmH * share,
  };
}

/** weather 须已换算到机位处，见 weatherAround */
export function cloudsFrom(weather: Weather, elevationM: number): CloudView {
  const { cover, lowCloud } = weather;
  const falling = downfall(weather);
  const [lowRise, ...rises] = cloudRises(elevationM);
  const [lowDepth, ...depths] = cloudDepths(falling);
  if (!lowCloud)
    return {
      cover,
      rises: [lowRise, ...rises],
      depths: [lowDepth, ...depths],
      slab: null,
      falling,
    };
  const standing = standingOf(lowCloud, elevationM);
  const immersion = Math.max(lowCloud.fog, smoothstep(...IMMERSION, cover[0]));
  const slab = {
    ...lowCloud,
    baseM: lowCloud.baseM - elevationM,
    topM: lowCloud.topM - elevationM,
    cover: standing === 'above' ? cover[0] : immersion,
  };
  if (standing === 'above')
    return {
      cover: [0, cover[1], cover[2]],
      rises: [lowRise, ...rises],
      depths: [lowDepth, ...depths],
      slab,
      falling,
    };
  if (standing === 'below')
    return {
      cover,
      rises: [Math.max(TOUCHING_KM, slab.baseM / 1000), ...rises],
      depths: [lowDepth, ...depths],
      slab,
      falling,
    };
  return {
    cover: [immersion, cover[1], cover[2]],
    rises: [TOUCHING_KM, ...rises],
    depths: [slab.extinction * slab.topM, ...depths],
    slab,
    falling,
  };
}
