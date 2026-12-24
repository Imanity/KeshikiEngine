/** 生成 public/data/constellations.json：星座连线，格式见 src/core/astro/constellations.ts。 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CONSTELLATION_NAMES, type ConstellationRow } from '../src/core/astro/constellations.ts';
import { fetchCached } from './fetch-cached.ts';
import { loadHyg } from './hyg.ts';

/** 端点均为依巴谷编号；CC BY-SA 4.0 */
const FIGURES =
  'https://raw.githubusercontent.com/Stellarium/stellarium/master/skycultures/modern/index.json';

interface Figure {
  id: string;
  lines: number[][];
}

const file = await fetchCached(FIGURES, 'stellarium-modern.json');
if (!file) throw new Error('Stellarium 的星座数据不存在');
const { constellations } = JSON.parse(file.toString('utf8')) as { constellations: Figure[] };
const stars = new Map((await loadHyg()).map((row) => [row('hip'), row]));

const starOf = (hip: number) => {
  const row = stars.get(String(hip));
  if (!row) throw new Error(`HYG 中没有 HIP ${hip}`);
  return row;
};

function toRow(name: string, lines: number[][]): ConstellationRow {
  const flux = [...new Set(lines.flat())]
    .map((hip) => 10 ** (-0.4 * Number(starOf(hip)('mag'))))
    .reduce((sum, value) => sum + value);
  return [
    name,
    Number((-2.5 * Math.log10(flux)).toFixed(1)),
    lines.map((line) =>
      line.map((hip) => {
        const row = starOf(hip);
        return [Number((Number(row('ra')) * 15).toFixed(3)), Number(Number(row('dec')).toFixed(3))];
      }),
    ),
  ];
}

const rows = constellations.flatMap(({ id, lines }) => {
  const abbreviation = id.split(' ').at(-1) ?? '';
  const name = CONSTELLATION_NAMES[abbreviation];
  if (!name) throw new Error(`不认识的星座 ${id}`);
  // 巨蛇座被蛇夫座分成两段，各标一次
  return abbreviation === 'Ser' ? lines.map((line) => toRow(name, [line])) : [toRow(name, lines)];
});
const text = JSON.stringify(rows);
await writeFile(join(import.meta.dirname, '../public/data/constellations.json'), text);
console.log(`星座 ${rows.length} 组，${(text.length / 1e3).toFixed(0)} kB`);
