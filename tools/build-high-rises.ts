/**
 * 生成 public/data/high-rises/：全球 100 m 以上的楼，供画出数公里以外的天际线，
 * 格式见 src/core/buildings/high-rises.ts。数据出自 OpenStreetMap，经由弗赖堡大学的 QLever 查询。
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type HeightTags, statedBottom, statedHeight } from '../src/core/buildings/height.ts';
import {
  type HighRise,
  LEAST_TALL_M,
  packOutline,
  type Section,
  simplify,
  tileOf,
} from '../src/core/buildings/high-rises.ts';
import { contains, type Ring, signedArea } from '../src/core/buildings/outline.ts';
import { queryEach, queryOsm } from './osm-query.ts';

const OUTPUT = join(import.meta.dirname, '../public/data/high-rises');
const RAD = Math.PI / 180;
const M_PER_DEGREE = 111_195;
const FOOT_M = 0.3048;
/** 轮廓偏离不超过这么多，数公里外看不出来，米 */
const TOLERANCE_M = 1.5;
/** 更细的多为天线与栏杆，m² */
const LEAST_AREA_M2 = 3;

/** 还没有建成的，以及不会有这么高的：后者多是把海拔或厘米当成了高度 */
const EXCLUDED =
  /^(construction|proposed|demolished|ruins|bridge|roof|house|detached|semidetached_house|terrace|bungalow|villa|cabin|farm.*|hut|shed|garages?)$/;
/** 本来就又细又高，或者内部没有分层的 */
const SLENDER =
  /tower|chimney|mast|cooling|silo|elevator|monument|religious|church|temple|mosque|stupa/;
/** 桁架与拉线塔的占地远大于塔身，没有部件描绘时不能按占地拉伸 */
const LATTICE = /^(tower|communications_tower|mast|antenna|crane|pylon)$/;
/** 平均一层高过此值，或高度与宽度之比过大，说明高度有误。最细的摩天楼约为 24 比 1 */
const HIGHEST_FLOOR_M = 12;
const MOST_SLENDER = 25;
/** 这么高的楼都有名气：没有维基数据的编号，也没有分部件描绘的，多半是标错了，米 */
const FAMOUS_M = 250;

/** 收拢成尖的屋顶；其余的形状在数公里外看不出来 */
const POINTED = /^(pyramidal|cone|onion)$/;

/** 部件的顶端达到整栋的这一比例，就由部件代替整栋；余下的是没有描绘或过细的塔尖 */
const COMPLETE = 0.8;
/** 部件的底面与下面一段的顶端相差不超过此值，才算有东西托着，米 */
const GAP_M = 5;

type Position = readonly [longitude: number, latitude: number];

interface Shape {
  /** 米，以第一点为原点，x 向东、y 向北 */
  outline: Ring;
  origin: Position;
  center: Position;
}

/** 地图上的一个对象：整栋楼，或其中的一个部件 */
interface Block {
  id: string;
  kind: string;
  name: string | null;
  guessed: boolean;
  bottomM: number;
  topM: number;
  /** 顶上收拢成尖的一截有多高 */
  spireM: number;
  /** 没有标注时为 0 */
  floors: number;
  shapes: Shape[];
}

/** 数字之后可以带单位，否则不可信 */
function metres(text: string) {
  const [, digits, unit] =
    /^(\d+(?:[.,]\d+)?)\s*(m|mts|meters|metres|ft|feet|')?$/.exec(text) ?? [];
  if (!digits) return undefined;
  const value = Number(digits.replace(',', '.'));
  return unit && /^(ft|feet|')$/.test(unit) ? value * FOOT_M : value;
}

const toMetres = (point: Position, origin: Position) => ({
  x: (point[0] - origin[0]) * M_PER_DEGREE * Math.cos(origin[1] * RAD),
  y: (point[1] - origin[1]) * M_PER_DEGREE,
});

const areaOf = ({ outline }: Shape) => Math.abs(signedArea(outline));

/** WKT 中各多边形的外圈；数公里外看不见内圈的天井 */
function shapesOf(wkt: string): Shape[] {
  return [...wkt.matchAll(/(?<=POLYGON\s*|\)\s*,\s*)\(\(([^()]+)\)/g)].flatMap(([, text]) => {
    const points = text.split(',').map((pair): Position => {
      const [longitude, latitude] = pair.trim().split(' ').map(Number);
      return [longitude, latitude];
    });
    const [origin, ...rest] = points;
    // 首尾两点相同，去掉一个
    const ring = points.slice(0, -1).map((point) => toMetres(point, origin));
    const mean = (axis: 0 | 1) => rest.reduce((sum, point) => sum + point[axis], 0) / rest.length;
    const shape = {
      outline: simplify(ring, TOLERANCE_M),
      origin,
      center: [mean(0), mean(1)] as const,
    };
    return shape.outline.length < 3 || areaOf(shape) < LEAST_AREA_M2 ? [] : [shape];
  });
}

const centerOf = ({ shapes }: Block) => shapes[0].center;

const contain = ({ shapes }: Block, point: Position) =>
  shapes.some(({ outline, origin }) => {
    const { x, y } = toMetres(point, origin);
    return contains(outline, x, y);
  });

const COLUMNS = [
  'height',
  'building:levels',
  'min_height',
  'building:min_level',
  'name',
  'name:zh',
  'name:zh-Hans',
  'roof:shape',
  'roof:height',
];

async function download(kind: string, tall: [key: string, pattern: string][]) {
  const ids = new Set<string>();
  for (const [key, pattern] of tall) {
    const rows = await queryOsm(
      `SELECT DISTINCT ?o WHERE { ?o key:${key} ?h . FILTER REGEX(STR(?h), "${pattern}") . ?o key:${kind} ?b }`,
    );
    // 单独的点没有轮廓
    for (const [id] of rows) if (!id.startsWith('node')) ids.add(id);
  }
  const optional = COLUMNS.map((key, i) => `OPTIONAL { ?o key:${key} ?v${i} }`).join(' ');
  const rows = await queryEach(
    [...ids],
    (batch) => `SELECT ?o ?w ?b ${COLUMNS.map((_, i) => `?v${i}`).join(' ')} WHERE {
      VALUES ?o { ${batch} } ?o geo:hasGeometry/geo:asWKT ?w . ?o key:${kind} ?b . ${optional} }`,
  );
  return rows.flatMap(parse);
}

function parse(row: string[]): Block[] {
  const [id, wkt, kind, height, levels, minHeight, minLevel, name, zh, hans, roof, roofHeight] =
    row;
  if (EXCLUDED.test(kind)) return [];
  const tags: HeightTags = {
    class: kind,
    height: metres(height),
    num_floors: metres(levels),
    min_height: metres(minHeight),
    min_floor: metres(minLevel),
  };
  const topM = statedHeight(tags);
  const shapes = shapesOf(wkt);
  if (topM === null || topM < LEAST_TALL_M || shapes.length === 0) return [];
  return [
    {
      id,
      kind,
      name: hans || zh || name || null,
      guessed: topM !== tags.height,
      bottomM: Math.min(statedBottom(tags), topM),
      topM,
      spireM: POINTED.test(roof) ? Math.min(metres(roofHeight) ?? 0, topM) : 0,
      floors: tags.num_floors ?? 0,
      shapes,
    },
  ];
}

/** 整栋楼的高度是否与层数、占地相称 */
function isPlausible({ kind, topM, floors, shapes }: Block) {
  if (SLENDER.test(kind)) return true;
  if (floors > 0) return topM / floors <= HIGHEST_FLOOR_M;
  return topM / Math.sqrt(Math.max(...shapes.map(areaOf))) <= MOST_SLENDER;
}

/** 按约 1 km 的格子查找附近的对象 */
function createGrid(blocks: Block[]) {
  const cells = new Map<string, Block[]>();
  const cellOf = (point: Position) => point.map((degrees) => Math.floor(degrees * 100));
  for (const block of blocks) {
    const key = cellOf(centerOf(block)).join();
    cells.set(key, [...(cells.get(key) ?? []), block]);
  }
  return (point: Position) => {
    const [x, y] = cellOf(point);
    return [-1, 0, 1].flatMap((dy) =>
      [-1, 0, 1].flatMap((dx) => cells.get(`${x + dx},${y + dy}`) ?? []),
    );
  };
}

interface HighRiseModel extends Pick<Block, 'name' | 'guessed'> {
  whole: Block;
  sections: Block[];
}

/** 同一栋楼的各段归在一起；由部件描绘的，以部件代替整栋 */
function assemble(wholes: Block[], parts: Block[]): HighRiseModel[] {
  const near = createGrid(parts);
  const used = new Set<Block>();
  const models = wholes.flatMap((whole): HighRiseModel[] => {
    const inside = near(centerOf(whole)).filter(
      (part) => !used.has(part) && contain(whole, centerOf(part)),
    );
    const topM = Math.max(0, ...inside.map((part) => part.topM));
    // 层数推算的高度不如部件可信
    const complete = topM >= COMPLETE * whole.topM || (whole.guessed && inside.length > 1);
    if (complete) for (const part of inside) used.add(part);
    else if (LATTICE.test(whole.kind)) return [];
    const { name } = whole;
    return [
      { whole, name, guessed: whole.guessed && !complete, sections: complete ? inside : [whole] },
    ];
  });
  // 整栋没有收录的，部件之间互相重叠的算作一栋
  for (const part of parts) {
    if (used.has(part)) continue;
    const sections = [part];
    used.add(part);
    for (const section of sections)
      for (const other of near(centerOf(section)))
        if (!used.has(other) && overlaps(section, other)) {
          used.add(other);
          sections.push(other);
        }
    models.push({ whole: part, name: null, guessed: false, sections });
  }
  return models;
}

const overlaps = (a: Block, b: Block) => contain(a, centerOf(b)) || contain(b, centerOf(a));

/** 低于 100 m 的部件没有收录；下面没有东西托着的，延伸到地面 */
const bottomOf = (section: Block, all: Block[]) =>
  all.some(
    (other) =>
      other.bottomM < section.bottomM &&
      other.topM >= section.bottomM - GAP_M &&
      overlaps(other, section),
  )
    ? section.bottomM
    : 0;

const round = (value: number) => Math.round(value * 10) / 10;

const encode = ({ name, guessed, sections }: HighRiseModel): HighRise => [
  name,
  guessed ? 1 : 0,
  ...sections.flatMap((section) =>
    section.shapes.map(
      ({ origin, outline }): Section => [
        round(bottomOf(section, sections)),
        round(section.topM),
        round(section.spireM),
        ...packOutline(
          outline.map(({ x, y }) => [
            origin[0] + x / M_PER_DEGREE / Math.cos(origin[1] * RAD),
            origin[1] + y / M_PER_DEGREE,
          ]),
        ),
      ],
    ),
  ),
];

/** 有维基数据编号的 */
async function findFamous(blocks: Block[]) {
  const rows = await queryEach(
    blocks.map(({ id }) => id),
    (batch) => `SELECT DISTINCT ?o WHERE { VALUES ?o { ${batch} } ?o key:wikidata ?q }`,
  );
  return new Set(rows.map(([id]) => id));
}

const TALL = '^[1-9][0-9][0-9]';
const buildings = (
  await download('building', [
    ['height', TALL],
    ['building:levels', '^([3-9][0-9]|1[0-9][0-9])$'],
  ])
).filter(isPlausible);
const known = new Set(buildings.map(({ id }) => id));
const isNew = ({ id }: Block) => !known.has(id);
const structures = (await download('man_made', [['height', TALL]]))
  .filter(isPlausible)
  .filter(isNew);
const parts = (await download('building:part', [['height', TALL]])).filter(isNew);

const models = assemble([...buildings, ...structures], parts);
const famous = await findFamous(
  models.flatMap(({ whole }) => (whole.topM >= FAMOUS_M ? [whole] : [])),
);
const kept = models.filter(
  ({ whole, sections }) => whole.topM < FAMOUS_M || sections.length > 1 || famous.has(whole.id),
);

const tiles = new Map<string, HighRise[]>();
for (const model of kept) {
  const [longitude, latitude] = centerOf(model.whole);
  const name = tileOf(latitude * RAD, longitude * RAD);
  tiles.set(name, [...(tiles.get(name) ?? []), encode(model)]);
}
await rm(OUTPUT, { recursive: true, force: true });
await mkdir(OUTPUT, { recursive: true });
for (const [name, rows] of tiles)
  await writeFile(join(OUTPUT, `${name}.json`), JSON.stringify(rows));
await writeFile(join(OUTPUT, 'index.json'), JSON.stringify([...tiles.keys()].sort()));
console.log(`${kept.length} 栋，${tiles.size} 块`);
