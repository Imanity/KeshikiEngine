/**
 * 由 AT-HYG 星表生成 public/data/stars/*.bin：亮于 11 等、且不在 stars.bin 中的恒星。
 * stars.bin 出自依巴谷星表，暗于约 7.5 等就不完备，因此这里也有约 4 万颗 7.5–9 等的星。
 * 分块格式见 src/core/astro/star-tile.ts。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { encodeStar } from '../src/core/astro/star-tile.ts';
import { angleBetween, fromLonLat, RAD, type Vec3 } from '../src/core/math/vec3.ts';
import { loadAtHyg } from './hyg.ts';

const LIMITING_MAGNITUDE = 11;
/** stars.bin 收录了 HYG 中亮于 9 等的恒星；两星表的星等略有出入，留出余量 */
const KNOWN_MAGNITUDE = 8.8;
/** 自行归算到的历元，与 build-stars.ts 相同 */
const YEARS = 2027 - 2000;
/** 与 stars.bin 中的恒星相距小于此值即视为同一颗；密近双星的位置在两个星表中可差几角秒 */
const SAME_STAR = (5 / 3600) * RAD;

const inData = (path: string) => join(import.meta.dirname, '../public/data', path);

/** 第谷星等 → V、B−V：《依巴谷与第谷星表》式 2.2.1、2.2.2 */
const toJohnson = (magnitude: number, color: number, isTycho: boolean) =>
  isTycho ? { magnitude: magnitude - 0.09 * color, bv: 0.85 * color } : { magnitude, bv: color };

const catalog = (await loadAtHyg()).map((row) => {
  const number = (name: string) => Number(row(name));
  const toRadians = (YEARS / 3.6e6) * RAD;
  const latitude = number('dec') * RAD + number('pmdec') * toRadians;
  const longitude = number('ra') * 15 * RAD + (number('pmra') * toRadians) / Math.cos(latitude);
  return {
    inHyg: row('hyg') !== '',
    direction: fromLonLat(longitude, latitude),
    // 色指数缺失时为 0，按白色处理
    ...toJohnson(number('mag'), number('ci'), row('mag_src') === 'T'),
  };
});

/** 判断是否已收录于 stars.bin。以立方格索引，格子大于匹配半径，只需比较相邻格。 */
async function createMatcher() {
  const cell = SAME_STAR * 2;
  const grid = new Map<string, Vec3[]>();
  const stars = await readFile(inData('stars.bin'));
  for (let at = 0; at < stars.length; at += 12) {
    const star = fromLonLat(stars.readFloatLE(at), stars.readFloatLE(at + 4));
    const key = star.map((c) => Math.floor(c / cell)).join();
    grid.set(key, [...(grid.get(key) ?? []), star]);
  }
  const steps = [-1, 0, 1];
  const offsets = steps.flatMap((i) => steps.flatMap((j) => steps.map((k): Vec3 => [i, j, k])));
  return (direction: Vec3) =>
    offsets.some((offset) =>
      grid
        .get(direction.map((c, i) => Math.floor(c / cell) + offset[i]).join())
        ?.some((star) => angleBetween(star, direction) < SAME_STAR),
    );
}

const isKnown = await createMatcher();
const stars = catalog
  .filter(({ magnitude }) => magnitude <= LIMITING_MAGNITUDE)
  .filter(({ magnitude, inHyg }) => !(inHyg && magnitude < KNOWN_MAGNITUDE))
  .filter(({ direction }) => !isKnown(direction))
  .sort((a, b) => a.magnitude - b.magnitude);

const tiles = new Map<number, Uint8Array[]>();
for (const star of stars) {
  const { tile, record } = encodeStar(star);
  const records = tiles.get(tile);
  if (records) records.push(record);
  else tiles.set(tile, [record]);
}
await mkdir(inData('stars'), { recursive: true });
for (const [tile, records] of tiles)
  await writeFile(inData(`stars/${tile}.bin`), Buffer.concat(records));

const brighterThan = (limit: number) => stars.filter(({ magnitude }) => magnitude < limit).length;
console.log(`星表 ${catalog.length} 颗，写入 ${stars.length} 颗，共 ${tiles.size} 块`);
console.log(`亮于 9、8、7 等的各 ${brighterThan(9)}、${brighterThan(8)}、${brighterThan(7)} 颗`);
