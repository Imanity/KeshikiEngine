import type { Site } from '../astro/horizontal.ts';
import type { Vec3 } from '../math/vec3.ts';
import { memoizeLast } from '../memoize.ts';
import { groundTrack } from '../terrain/geodesy.ts';
import { EARTH, MEDIUM } from './light-path.ts';
import type { Atlas } from './pollution-atlas.ts';
import { temperatureToLinearRgb } from './star-color.ts';
import { buildTable, sample, type Table } from './table.ts';
import {
  luminanceOf,
  luminanceToSurfaceBrightness,
  surfaceBrightnessToLuminance,
} from './units.ts';

/** 无月、无光污染时的典型天顶亮度，Noll 等 2012 表 5（太阳活动低年）；图集的作者也取 22 */
export const NATURAL_SKY = surfaceBrightnessToLuminance(22);

/** 人工天顶亮度（cd/m²）与 SQM 读数互换，后者含自然天光 */
export const toSqm = (artificial: number) => luminanceToSurfaceBrightness(NATURAL_SKY + artificial);
export const fromSqm = (sqm: number) =>
  Math.max(0, surfaceBrightnessToLuminance(sqm) - NATURAL_SKY);

/** 各级 Bortle 的最亮天顶，由 1 级起；取自 Dark Skies Awareness 的对照表，8、9 级不再区分 */
const BORTLE_LIMITS = [21.76, 21.6, 21.3, 20.3, 19.25, 18.5, 18];

/** 由天顶亮度估计的 Bortle 等级。Bortle 描述的是整片天空，因此只能作参考。 */
export function bortleOf(sqm: number) {
  const index = BORTLE_LIMITS.findIndex((limit) => sqm >= limit);
  return index < 0 ? '8–9' : String(index + 1);
}

/** 高压钠灯约 2000 K，LED 路灯多为 3000–4000 K；取两者混合的典型值 */
export const LAMP_COLOR = temperatureToLinearRgb(3000);

/**
 * 阴天时云底被灯光照亮的亮度，参数为云下当地晴夜的人工天顶亮度，单位均为 cd/m²。
 * Kyba 等 2011 在柏林测得：云层使市内的天空变亮 10.1 倍，距市中心 32 km 处变亮 2.8 倍。
 * 两处的人工亮度由图集查得为 2.32 与 0.283 mcd/m²，据此拟合为幂函数；更亮、更暗处为外推。
 */
export const overcastLuminance = (artificial: number) => 1.27e-3 * (artificial / 2.83e-4) ** 1.42;

/** 计入多远以内的灯光；更远的光柱已沉到地平线下 */
export const REACH_KM = 300;
/** 几乎没有空气散射的高度 */
const TOP_KM = 30;
const PATH_STEPS = 48;
/** 各方位上沿地面取样的距离，由近及远加密 */
const NEAREST_KM = 0.5;
const TRACK_STEPS = 64;
/** 查找表：方位 × 高度，高度按平方根分布，地平线附近更密 */
export const SKYGLOW_SIZE = [97, 48] as const;

export interface Skyglow {
  /** 晴空中的人工亮度，线性 RGB，cd/m² */
  sky: Table;
  /**
   * 视线所及的低、中、高云被灯光照亮的亮度，cd/m²，按阴天计。rises 为各层云底高出机位的距离，km；
   * 低云在脚下时为负，按俯角查表。
   */
  overcast: (rises: Vec3) => Table;
}

/** 低云的高度随时间改变，每变化这么多才重新计算，km；远小于推断的误差 */
const RISE_STEP_KM = 0.05;

/** 某方位上，距离（km）→ 该处地面上空的人工天顶亮度 */
export type Track = (distanceKm: number) => number;

const trackDistance = (step: number) =>
  NEAREST_KM * (REACH_KM / NEAREST_KM) ** (step / (TRACK_STEPS - 1));

/** 沿各方位查一次图集，之后各高度的视线共用。 */
export function tracksAround(brightness: Atlas, site: Site): (azimuth: number) => Track {
  const here = brightness(site);
  return (azimuth) => {
    const along = groundTrack(site, azimuth);
    const values = Array.from({ length: TRACK_STEPS }, (_, step) => {
      const [latitude, longitude] = along(trackDistance(step) * 1000);
      return brightness({ latitude, longitude });
    });
    return (distance) => {
      if (distance <= NEAREST_KM) return here + (values[0] - here) * (distance / NEAREST_KM);
      const position =
        (Math.log(distance / NEAREST_KM) / Math.log(REACH_KM / NEAREST_KM)) * (TRACK_STEPS - 1);
      if (position >= TRACK_STEPS - 1) return 0;
      const step = Math.floor(position);
      return values[step] + (values[step + 1] - values[step]) * (position - step);
    };
  };
}

/** 从海拔 altitude（km）处沿仰角正弦为 sinView 的方向，到达高出 rise 处的距离 */
export function distanceToRise(altitude: number, sinView: number, rise: number) {
  const r = EARTH + altitude;
  return Math.sqrt(r * r * sinView * sinView + rise * (2 * r + rise)) - r * sinView;
}

/** 俯视时到达脚下 drop 处的距离，km；视线高过云海的边缘时，取边缘的距离 */
function distanceToDrop(altitude: number, sinDown: number, drop: number) {
  const r = EARTH + altitude;
  const edge = drop * (2 * r - drop);
  const inside = r * r * sinDown * sinDown - edge;
  return inside < 0 ? Math.sqrt(edge) : r * sinDown - Math.sqrt(inside);
}

/**
 * 沿视线累加被灯光照亮的空气。
 *
 * 图集给出各地的天顶亮度，也就是当地整条空气柱散射光之和。假设散射光在柱内按空气与气溶胶的
 * 密度分布，斜向的视线依次穿过远处各地的空气柱，累加各段即得该方向的亮度。朝向城市的低空
 * 因此更亮，形成光穹；天顶方向恰好还原图集的数值。
 */
function lightAlong(track: Track, altitude: number, sinView: number): Vec3 {
  const length = Math.min(REACH_KM, distanceToRise(altitude, sinView, TOP_KM));
  const cosView = Math.sqrt(1 - sinView * sinView);
  const r = EARTH + altitude;
  const light: Vec3 = [0, 0, 0];
  const through: Vec3 = [1, 1, 1];
  let start = 0;
  for (let i = 1; i <= PATH_STEPS; i++) {
    const end = length * (i / PATH_STEPS) ** 2;
    const [s, ds] = [(start + end) / 2, end - start];
    start = end;
    const height = Math.sqrt(r * r + s * s + 2 * r * s * sinView) - EARTH;
    const below = track(s * cosView);
    const byRayleigh = Math.exp(-height / MEDIUM.RAYLEIGH_SCALE);
    const byAerosol = Math.exp(-height / MEDIUM.AEROSOL_SCALE);
    for (let c = 0; c < 3; c++) {
      const scattering = MEDIUM.RAYLEIGH[c] * byRayleigh + MEDIUM.AEROSOL[c] * byAerosol;
      const passed = Math.exp(-scattering * ds);
      light[c] += through[c] * (1 - passed) * below;
      through[c] *= passed;
    }
  }
  return light;
}

/** 由四周的灯光计算整片天空的人工亮度。 */
export function buildSkyglow(brightness: Atlas, site: Site): Skyglow {
  const altitude = site.elevationM / 1000;
  // 灯光均匀时的天顶，用来把散射份额归一为图集的亮度
  const column = lightAlong(() => 1, altitude, 1).map((light, c) => light * LAMP_COLOR[c]) as Vec3;
  const scale = LAMP_COLOR.map((c) => c / luminanceOf(column)) as Vec3;
  const track = tracksAround(brightness, site);
  const byAzimuth = Array.from({ length: SKYGLOW_SIZE[0] }, (_, i) =>
    track((i / (SKYGLOW_SIZE[0] - 1)) * 2 * Math.PI),
  );
  const towards = (u: number) => byAzimuth[Math.round(u * (SKYGLOW_SIZE[0] - 1))];
  const elevation = (v: number) => v * v * (Math.PI / 2);
  const overcast = memoizeLast((...rises: Vec3) =>
    buildTable(...SKYGLOW_SIZE, (u, v) =>
      rises.map((rise) => {
        const sinView = Math.sin(elevation(v));
        const distance =
          rise < 0
            ? distanceToDrop(altitude, sinView, -rise)
            : distanceToRise(altitude, sinView, rise);
        return overcastLuminance(towards(u)(distance * Math.cos(elevation(v))));
      }),
    ),
  );
  return {
    sky: buildTable(...SKYGLOW_SIZE, (u, v) => {
      const light = lightAlong(towards(u), altitude, Math.sin(elevation(v)));
      return light.map((value, c) => value * scale[c]);
    }),
    overcast: ([low, mid, high]) =>
      overcast(Math.round(low / RISE_STEP_KM) * RISE_STEP_KM, mid, high),
  };
}

/** 查某方向的值；低于地平线时按对称处理，与天空的其他成分一致。 */
export function sampleSky(table: Table, [east, north, height]: Vec3): Vec3 {
  const azimuth = Math.atan2(east, north) / (2 * Math.PI);
  const elevation = Math.atan2(Math.abs(height), Math.hypot(east, north)) / (Math.PI / 2);
  return sample(table, azimuth - Math.floor(azimuth), Math.sqrt(elevation));
}
