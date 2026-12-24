import type { Facade } from './massing.ts';

export interface LookTags {
  class?: string;
  facade_color?: string;
  facade_material?: string;
  roof_color?: string;
}

/** 太小、太矮或细长的不开窗：棚子、天线、塔柱 */
const LEAST_AREA_M2 = 40;
const LEAST_HEIGHT_M = 2.5;
const PILLAR_AREA_M2 = 150;
/**
 * 高度与边长之比超过这么多的是塔。由实测的模型以平均截面计：
 * 晴空塔为 12、东京塔 11、名古屋电视塔 15，东京与横滨的高楼都在 8 以内。
 */
const SLENDER = 10;
/** 这么高的楼多为玻璃幕墙 */
const TALL_M = 100;
const TALL_OFFICE_M = 40;

const WINDOWLESS = new Set([
  'barn',
  'bridge_structure',
  'bunker',
  'carport',
  'cowshed',
  'digester',
  'garage',
  'garages',
  'greenhouse',
  'hangar',
  'hut',
  'military',
  'parking',
  'roof',
  'shed',
  'silo',
  'storage_tank',
  'transformer_tower',
  'warehouse',
]);
const OFFICES = new Set(['commercial', 'hotel', 'office']);

/** PLATEAU 注明的用途 → 地图上的类别；见《3D都市モデル標準製品仕様書》的 Building_usage */
const USAGES: Record<string, string> = {
  業務施設: 'office',
  商業施設: 'commercial',
  宿泊施設: 'hotel',
  運輸倉庫施設: 'warehouse',
};

export const usageClass = (usage: string | null) => USAGES[usage ?? ''];

const isSlender = (areaM2: number, heightM: number) => heightM / Math.sqrt(areaM2) > SLENDER;

/** 实测的楼有体积可用，据此认出占地很大的铁塔 */
export const isTower = (volumeM3: number, heightM: number) =>
  isSlender(volumeM3 / heightM, heightM);

/** bottomM 与 topM 为底面与顶端离地的高度 */
export function facadeOf(tags: LookTags, areaM2: number, bottomM: number, topM: number): Facade {
  const heightM = topM - bottomM;
  if (areaM2 < LEAST_AREA_M2 || heightM < LEAST_HEIGHT_M) return 'blank';
  if (areaM2 < PILLAR_AREA_M2 && isSlender(areaM2, heightM)) return 'blank';
  if (tags.class && WINDOWLESS.has(tags.class)) return 'blank';
  const office = tags.class !== undefined && OFFICES.has(tags.class);
  if (tags.facade_material === 'glass' || topM >= TALL_M || (office && topM >= TALL_OFFICE_M))
    return 'curtain';
  return 'windows';
}

type Color = [r: number, g: number, b: number];

const toLinear = (value: number) =>
  value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;

/** 标注的颜色 → 线性反照率；不是 #rgb 或 #rrggbb 时为 null */
export function parseColor(text = ''): Color | null {
  const digits = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text)?.[1];
  if (!digits) return null;
  const size = digits.length / 3;
  return [0, 1, 2].map((i) => {
    const part = digits.slice(i * size, (i + 1) * size);
    // 真实的墙面很少反射八成以上的光
    return 0.8 * toLinear(Number.parseInt(size === 1 ? part + part : part, 16) / 255);
  }) as Color;
}

/** 常见材料的反照率，线性 RGB；多数取灰泥、混凝土与石材的 0.3–0.55 */
const MATERIALS: Record<string, Color> = {
  brick: [0.33, 0.17, 0.12],
  wood: [0.3, 0.2, 0.12],
  timber_framing: [0.45, 0.38, 0.3],
  stone: [0.38, 0.35, 0.3],
  metal: [0.45, 0.46, 0.48],
};
/** 没有标注时的外墙，随机选用 */
const WALLS: Color[] = [
  [0.52, 0.49, 0.43],
  [0.45, 0.45, 0.44],
  [0.5, 0.42, 0.33],
  [0.56, 0.55, 0.52],
  [0.36, 0.27, 0.21],
  [0.42, 0.38, 0.33],
];
/** 幕墙的边框与窗间 */
const FRAMES: Color[] = [
  [0.3, 0.32, 0.34],
  [0.42, 0.43, 0.44],
  [0.2, 0.22, 0.25],
];
const ROOF: Color = [0.2, 0.19, 0.18];

export function wallColor(tags: LookTags, facade: Facade, seed: number): Color {
  const known = parseColor(tags.facade_color) ?? MATERIALS[tags.facade_material ?? ''];
  const choices = facade === 'curtain' ? FRAMES : WALLS;
  // 与窗的宽窄错开，不让同色的楼总有同样的窗
  return known ?? choices[Math.floor(((seed * 7.3) % 1) * choices.length)];
}

/** 每栋楼固定的随机数，0–1 */
export function seedOf(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (Math.imul(hash, 31) + id.charCodeAt(i)) | 0;
  return ((Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d) >>> 0) % 4096) / 4096;
}

export const roofColor = (tags: LookTags) => parseColor(tags.roof_color) ?? ROOF;
