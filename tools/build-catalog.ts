/**
 * 生成 public/data/catalog.json，供搜索使用，格式见 src/core/astro/catalog.ts。
 * 深空天体出自 OpenNGC，恒星出自 HYG；恒星的中文名出自 Stellarium 的中国星官数据，日文名出自维基数据。
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type CatalogRow, KINDS, type Kind } from '../src/core/astro/catalog.ts';
import { RAD } from '../src/core/math/vec3.ts';
import { DEEP_SKY_NAMES } from './deep-sky-names.ts';
import { fetchCached } from './fetch-cached.ts';
import { loadHyg } from './hyg.ts';
import { loadJapaneseNames } from './japanese-names.ts';
import { loadOpenNgc } from './open-ngc.ts';
import type { Row } from './table.ts';

const STAR_NAMES =
  'https://raw.githubusercontent.com/Stellarium/stellarium/master/skycultures/chinese/index.json';
/** 没有专名的深空天体，只收录亮于此值的 */
const LIMITING_MAGNITUDE = 13.5;

/** OpenNGC 的类型；不在此表中的（恒星、误认等）不收录 */
const KIND_OF_TYPE: Record<string, Kind> = {
  G: '星系',
  GPair: '星系群',
  GTrpl: '星系群',
  GGroup: '星系群',
  OCl: '疏散星团',
  '*Ass': '疏散星团',
  GCl: '球状星团',
  PN: '行星状星云',
  Neb: '星云',
  HII: '星云',
  EmN: '星云',
  RfN: '星云',
  DrkN: '星云',
  'Cl+N': '星云',
  SNR: '超新星遗迹',
};

const GREEK: Record<string, string> = Object.fromEntries(
  'Alp:α Bet:β Gam:γ Del:δ Eps:ε Zet:ζ Eta:η The:θ Iot:ι Kap:κ Lam:λ Mu:μ Nu:ν Xi:ξ Omi:ο Pi:π Rho:ρ Sig:σ Tau:τ Ups:υ Phi:φ Chi:χ Psi:ψ Ome:ω'
    .split(' ')
    .map((pair) => pair.split(':')),
);

/** 比星官名更通行的称呼，按依巴谷编号 */
const POPULAR_NAMES: Record<string, string> = {
  11767: '北极星',
  30438: '老人星',
  32349: '天狼星',
  91262: '织女星',
  97649: '牛郎星',
};

/** 维基数据把编号记在双星中的一颗上，此处改用整个星的名称 */
const JAPANESE_NAMES: Record<string, string> = { 32349: 'シリウス', 113368: 'フォーマルハウト' };

/** 标注用的英文名、日文名 */
type Translations = [en?: string, ja?: string];

const round = (value: number, digits: number) => Number(value.toFixed(digits));

/** NGC0224 → NGC 224 */
const readable = (code: string) => code.replace(/^([A-Za-z]+)0*(\d)/, '$1 $2');

async function deepSkyRows() {
  const objects = await loadOpenNgc();
  const unused = new Set(Object.keys(DEEP_SKY_NAMES));
  const rows = objects.flatMap((object): CatalogRow[] => {
    const kind = KIND_OF_TYPE[object.type];
    const known = DEEP_SKY_NAMES[object.name];
    unused.delete(object.name);
    const isNamed = known || object.commonNames.length > 0 || object.messier !== null;
    if (!kind || !(isNamed || (object.magnitude ?? 99) <= LIMITING_MAGNITUDE)) return [];
    const codes = [
      ...(object.messier === null ? [] : [`M ${object.messier}`]),
      readable(object.name),
    ];
    const translations: Translations = known ? [known.en, known.ja ?? codes[0]] : [];
    const aliases = known ? [known.en, ...(known.ja ? [known.ja] : [])] : [];
    const names = [...(known?.zh ?? []), ...codes, ...aliases, ...object.commonNames];
    return [
      [
        [...new Set(names)],
        KINDS.indexOf(kind),
        round(object.ra / RAD, 3),
        round(object.dec / RAD, 3),
        object.magnitude,
        object.major,
        ...translations,
      ],
    ];
  });
  if (unused.size > 0) throw new Error(`OpenNGC 中没有 ${[...unused].join('、')}`);
  return rows;
}

async function loadStarNames() {
  const file = await fetchCached(STAR_NAMES, 'stellarium-chinese.json');
  if (!file) throw new Error('Stellarium 的中国星官数据不存在');
  const { common_names } = JSON.parse(file.toString('utf8')) as {
    common_names: Record<string, { native?: string }[]>;
  };
  return (hip: string) => [
    ...(POPULAR_NAMES[hip] ? [POPULAR_NAMES[hip]] : []),
    ...(common_names[`HIP ${hip}`] ?? []).flatMap(({ native }) => (native ? [native] : [])),
  ];
}

/** 天鹅座 α 等写成「α Cyg」；α¹ 的编号在 HYG 中为 Alp-1 */
function bayerName(row: Row) {
  const [letter, index] = row('bayer').split('-');
  const greek = GREEK[letter];
  return greek ? [`${greek}${index ?? ''} ${row('con')}`] : [];
}

/** 没有字母的亮星以星座内的编号称呼，例如 61 Cyg */
const flamsteedName = (row: Row) => (row('flam') ? `${row('flam')} ${row('con')}` : null);

async function starRows() {
  const [chineseNames, stars] = await Promise.all([loadStarNames(), loadHyg()]);
  const codeOf = (row: Row) => `HIP ${row('hip')}`;
  const famous = stars.filter((row) => row('proper') && row('hip'));
  const japaneseNames = await loadJapaneseNames(famous.map(codeOf));
  return stars.flatMap((row): CatalogRow[] => {
    const chinese = row('hip') === '' ? [] : chineseNames(row('hip'));
    const latin = [...(row('proper') ? [row('proper')] : []), ...bayerName(row)];
    if (chinese.length + latin.length === 0) return [];
    const japanese = JAPANESE_NAMES[row('hip')] ?? japaneseNames.get(codeOf(row));
    const names = [...chinese, ...latin, ...(japanese ? [japanese] : [])];
    const english = latin[0] ?? flamsteedName(row) ?? codeOf(row);
    const translated = japanese !== undefined || english !== names[0];
    const translations: Translations = translated ? [english, japanese] : [];
    return [
      [
        [...new Set(names)],
        KINDS.indexOf('恒星'),
        round(Number(row('ra')) * 15, 3),
        round(Number(row('dec')), 3),
        round(Number(row('mag')), 1),
        null,
        ...translations,
      ],
    ];
  });
}

const [deepSky, stars] = await Promise.all([deepSkyRows(), starRows()]);
/** 没有日文名的行到英文名为止 */
const trimmed = [...deepSky, ...stars].map((row) => row.filter((cell) => cell !== undefined));
const text = JSON.stringify(trimmed);
await writeFile(join(import.meta.dirname, '../public/data/catalog.json'), text);
console.log(
  `深空天体 ${deepSky.length} 个，恒星 ${stars.length} 颗，${(text.length / 1e3).toFixed(0)} kB`,
);
