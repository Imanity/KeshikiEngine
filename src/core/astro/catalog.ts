import { fromLonLat, RAD } from '../math/vec3.ts';
import { fixedObject, type SkyObject } from './sky-object.ts';

export const KINDS = [
  '恒星',
  '星系',
  '疏散星团',
  '球状星团',
  '行星状星云',
  '星云',
  '超新星遗迹',
  '星系群',
  '太阳系',
  '天区',
  '彗星',
  '流星雨辐射点',
  '空间站',
] as const;
export type Kind = (typeof KINDS)[number];

/**
 * public/data/catalog.json 中的一行：名称（最通行的在前）、类型在 KINDS 中的序号、
 * J2000 赤经赤纬（度）、星等、长轴（角分），未知为 null；
 * 标注用的英文名与日文名，与第一个名称相同时省略。由 tools/build-catalog.ts 生成。
 */
export type CatalogRow = [
  names: string[],
  kind: number,
  raDeg: number,
  decDeg: number,
  magnitude: number | null,
  sizeArcmin: number | null,
  en?: string,
  ja?: string,
];

const STAR_FOV = 8 * RAD;
const [MIN_FOV, MAX_FOV] = [0.1 * RAD, 60 * RAD];
/** 大小未知的天体按此估计 */
const UNKNOWN_SIZE = (10 / 60) * RAD;

/** 视场取长轴的 2.5 倍，天体约占画面宽度的四成 */
const framing = (size: number | null) =>
  Math.min(MAX_FOV, Math.max(MIN_FOV, 2.5 * (size ?? UNKNOWN_SIZE)));

export type CatalogObject = ReturnType<typeof fromRow>;

export function fromRow([names, kind, ra, dec, magnitude, sizeArcmin, en, ja]: CatalogRow) {
  const size = sizeArcmin === null ? null : (sizeArcmin / 60) * RAD;
  return fixedObject({
    names,
    translations: { en, ja },
    kind: KINDS[kind],
    direction: fromLonLat(ra * RAD, dec * RAD),
    magnitude,
    size,
    fov: KINDS[kind] === '恒星' ? STAR_FOV : framing(size),
  });
}

/** 使「M 31」「m31」「Messier 31」「织女星」「织女」等写法一致 */
export const normalizeName = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\s\-–'’()（）]|\p{M}/gu, '')
    .replace(/^messier/, 'm')
    .replace(/(?<=..)星$/, '');

const [EXACT, PREFIX, PARTIAL] = [0, 1, 2];

function rank(names: string[], query: string) {
  let best = Number.POSITIVE_INFINITY;
  for (const name of names) {
    const at = name.indexOf(query);
    if (at < 0) continue;
    best = Math.min(best, name === query ? EXACT : at === 0 ? PREFIX : PARTIAL);
  }
  return best;
}

/** 按名称查找：完全相同的在前，其次是开头相同、包含；同一档中亮的在前。 */
export function createSearch<T extends Pick<SkyObject, 'names' | 'magnitude'>>(objects: T[]) {
  const index = objects.map((object) => ({ object, names: object.names.map(normalizeName) }));
  return (text: string, limit: number) => {
    const query = normalizeName(text);
    if (!query) return [];
    return index
      .map(({ object, names }) => ({ object, rank: rank(names, query) }))
      .filter((match) => match.rank <= PARTIAL)
      .sort((a, b) => a.rank - b.rank || (a.object.magnitude ?? 99) - (b.object.magnitude ?? 99))
      .slice(0, limit)
      .map(({ object }) => object);
  };
}
