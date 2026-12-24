import { smoothstep } from '../math/smoothstep.ts';

/**
 * 由层数推算高度时的层高，米。取自 2026-12 的 OpenStreetMap 中 30 层以上、同时标有高度与层数的
 * 约 1.2 万栋：住宅的中位数为 3.1，办公、商业与旅馆 4.2。没有注明用途的，全球为 3.8、内地为 3.2，
 * 取使高度误差最小的值；与一律取 3.3 相比，误差的中位数由 13.0 m 降到 9.5 m。
 */
export const FLOOR_M = 3.3;
const HOME_FLOOR_M = 3.1;
const OFFICE_FLOOR_M = 4.2;
const HOMES = /^(apartments|residential|dormitory)$/;
const OFFICES = /^(office|commercial|hotel|retail)$/;

const floorOf = (kind = '') =>
  HOMES.test(kind) ? HOME_FLOOR_M : OFFICES.test(kind) ? OFFICE_FLOOR_M : FLOOR_M;

/**
 * 没有高度时按占地面积估计：[面积上限 m²，城市中的高度，小镇中的高度]，米。
 * 取自 2026-11 的数据中标有高度或层数者的中位数：城市为内地九城中心 6 km 见方内的 10369 栋，
 * 小镇为河口湖、轻井泽、高山、日光、箱根、富良野、丽江、大理、香格里拉、理塘各自中位数的中位数。
 * 标注者偏爱高楼，因此可能偏高。
 */
const TYPICAL_HEIGHTS: [areaM2: number, cityM: number, townM: number][] = [
  [200, 7, 7],
  [400, 17, 8],
  [800, 23, 10],
  [1500, 26, 13],
  [3000, 40, 12],
  [Number.POSITIVE_INFINITY, 22, 15],
];

/**
 * 从类别就能知道大致高度的，不看占地面积，米：加油站的顶棚很大，却只有一层高。
 * 取自 2026-12 的数据中柏林、东京、纽约等 16 处标有高度或层数者：
 * 单层的各类中位数为 2.5–4.0 m，独栋住宅、厂房与车站等低矮的为 6.4–8.9 m。
 */
const SINGLE_STOREY_M = 3.2;
const LOW_M = 7.5;
const SINGLE_STOREY = [
  'allotment_house',
  'bungalow',
  'carport',
  'farm_auxiliary',
  'garage',
  'garages',
  'greenhouse',
  'guardhouse',
  'houseboat',
  'hut',
  'kiosk',
  'outbuilding',
  'roof',
  'service',
  'shed',
  'shelter',
  'toilets',
  'transportation',
];
const LOW = [
  'detached',
  'house',
  'industrial',
  'kindergarten',
  'semidetached_house',
  'temple',
  'terrace',
  'train_station',
  'warehouse',
];
const CLASS_HEIGHTS = new Map([
  ...SINGLE_STOREY.map((name) => [name, SINGLE_STOREY_M] as const),
  ...LOW.map((name) => [name, LOW_M] as const),
]);

/** 估计的高度上下浮动的比例：全都一样高，远看是一块平板 */
const SPREAD = 0.25;

/** 是城市还是小镇，由大块占地的建筑所占的比例判断；平方米 */
const LARGE_M2 = 400;
const SHED_M2 = 50;
/**
 * 上述比例：日本的小镇与大理不到一成，丽江、理塘、阳朔 15%–18%，
 * 上海、北京、青岛、杭州、西安、大同为 31%–45%。
 */
const TOWN_TO_CITY = [0.1, 0.35] as const;

/** 由四周每栋建筑的占地面积判断像不像城市，0–1 */
export function cityLikeness(areasM2: number[]) {
  const houses = areasM2.filter((area) => area >= SHED_M2);
  const large = houses.filter((area) => area >= LARGE_M2);
  return smoothstep(...TOWN_TO_CITY, large.length / Math.max(1, houses.length));
}

/** kind 为地图上的类别；city 为像不像城市，0–1；seed 为 0–1，同一栋楼始终相同 */
export function guessHeight(kind: string | undefined, areaM2: number, city: number, seed: number) {
  const [, cityM, townM] = TYPICAL_HEIGHTS.find(([limit]) => areaM2 < limit) ?? TYPICAL_HEIGHTS[0];
  const typical = CLASS_HEIGHTS.get(kind ?? '') ?? townM + city * (cityM - townM);
  return typical * (1 + SPREAD * (2 * seed - 1));
}

/** 哈利法塔高 828 m；更高的数值是把海拔、厘米当成了高度 */
const HIGHEST_M = 830;

export interface HeightTags {
  class?: string;
  height?: number;
  num_floors?: number;
  min_height?: number;
  min_floor?: number;
}

/** 有依据的高度，由地面算起；没有标注时为 null */
export const statedHeight = ({ height, num_floors, class: kind }: HeightTags) =>
  [height, (num_floors ?? 0) * floorOf(kind)].find((metres) => metres && metres <= HIGHEST_M) ??
  null;

/** 悬空部件的底面离地的高度 */
export const statedBottom = ({ min_height, min_floor, class: kind }: HeightTags) =>
  min_height ?? (min_floor ?? 0) * floorOf(kind);
