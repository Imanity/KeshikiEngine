import { airmass, SEA_LEVEL_EXTINCTION } from '../photometry/atmosphere.ts';
import { EARTH } from '../photometry/light-path.ts';
import type { Shower } from './showers.ts';

/** 流星发光的高度，km；IMO 的流量密度也以此为准 */
const LAYER = 100;
/** ZHR 与流量密度以此极限星等为准 */
export const REFERENCE_LIMIT = 6.5;

/** 视线与发光层的交点：距离（km），以及单位立体角覆盖的水平面积（km²） */
export function layerAt(sinAltitude: number) {
  const rise = EARTH * sinAltitude;
  const distance = Math.sqrt(rise * rise + 2 * EARTH * LAYER + LAYER * LAYER) - rise;
  return { distance, area: (distance ** 2 * (EARTH + LAYER)) / (distance + rise) };
}

/** 流星比在天顶 100 km 处、没有大气时暗多少等；extinction 为天顶方向的消光 */
export const dimming = (sinAltitude: number, distance: number, extinction: number) =>
  5 * Math.log10(distance / LAYER) + extinction * airmass(sinAltitude);

/**
 * Koschack 与 Rendtel 1990（WGN 18, 44 与 119）：一名观测者的有效面积（km²），
 * 以及漏看的流星与看到的之比。两者之商把 ZHR 换算为流量密度，后来的论文普遍引用，
 * 例如 arXiv:2411.00183 式 4。
 */
const observedArea = ({ r }: Shower) => 37_200 / (r - 1.3) ** 0.748;
const missed = ({ r }: Shower) => 13.1 * r - 16.5;

/** 流量密度，颗/km²/小时，至 6.5 等，垂直于来向 */
export const fluxDensity = (shower: Shower, zhr: number) =>
  (zhr * missed(shower)) / observedArea(shower);

/**
 * 肉眼看到比极限亮 excess 等的流星的概率，同上；拟合式取自 R 软件包 vismeteor。
 * 刚达到极限的流星几乎都会漏看，亮 4 等时才看到一半。
 */
export function perception(excess: number) {
  const x = excess + 0.5;
  return x > 0 ? 1 - Math.exp(-(0.003 * x + 0.0056 * x ** 2 + 0.0014 * x ** 4)) : 0;
}

const STEP = Math.PI / 180;
/** 每 1° 高度一条，由地平线到天顶；取中点 */
export const BELTS = Array.from({ length: 90 }, (_, i) => {
  const altitude = (i + 0.5) * STEP;
  const sinAltitude = Math.sin(altitude);
  const { distance, area } = layerAt(sinAltitude);
  return {
    altitude,
    sinAltitude,
    distance,
    /** 整圈的面积，km² */
    area: area * Math.cos(altitude) * STEP * 2 * Math.PI,
  };
});

/** 各条的等效面积，km²：流星因远而暗，数量按 r 折减 */
export const beltAreas = ({ r }: Shower, extinction: number) =>
  BELTS.map(
    ({ sinAltitude, distance, area }) => area * r ** -dimming(sinAltitude, distance, extinction),
  );

/** 比观测者的极限星等暗于天顶消光的部分已计入极限星等，故以天顶为准 */
const STANDARD_EXTINCTION =
  SEA_LEVEL_EXTINCTION.rayleigh[1] +
  SEA_LEVEL_EXTINCTION.aerosol[1] +
  SEA_LEVEL_EXTINCTION.ozone[1];

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** 标准条件下整个天空的等效面积，km²；极限星等以天顶的星为准，因此扣除天顶的消光 */
export const standardArea = (shower: Shower) =>
  sum(beltAreas(shower, STANDARD_EXTINCTION)) * shower.r ** STANDARD_EXTINCTION;

/** ∫ p(Δm)·ln r·r^(−Δm) dΔm：亮于极限的流星中看到的比例 */
function seenShare({ r }: Shower) {
  const step = 0.02;
  return sum(
    Array.from({ length: 800 }, (_, i) => {
      const excess = -0.5 + (i + 0.5) * step;
      return perception(excess) * Math.log(r) * r ** -excess * step;
    }),
  );
}

/** 出现在天空中的流星，落在一名观测者视野内的比例；由此得到的数量与 ZHR 一致 */
export const gazeShare = (shower: Shower) =>
  observedArea(shower) / (missed(shower) * standardArea(shower) * seenShare(shower));
