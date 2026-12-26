/**
 * 生成 public/data/bridge-towers.json：全球悬索桥与斜拉桥的桥塔，供画出桥塔与缆索，
 * 格式见 src/core/roads/bridge-towers.ts。数据出自 OpenStreetMap，经由弗赖堡大学的 QLever 查询。
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type BridgeTower, packTowers } from '../src/core/roads/bridge-towers.ts';
import { queryOsm } from './osm-query.ts';

const OUTPUT = join(import.meta.dirname, '../public/data/bridge-towers.json');
const RAD = Math.PI / 180;
const M_PER_DEGREE = 111_195;
/** 没有注明是桥塔的，至少这么高才当作桥塔，米 */
const LEAST_M = 60;
/** 最高的是米约高架桥，343 m；更高的多半标错了，米 */
const MOST_M = 350;
/** 同一座桥塔的几条腿相距不超过此值，米 */
const SAME_TOWER_M = 55;
/** 桥墩比附近的桥塔矮得多，不到它的这一比例 */
const TOWER_SHARE = 0.6;
const NEXT_TOWER_M = 500;
/** 桥塔离注明了桥型的桥不超过此值，米 */
const SAME_BRIDGE_M = 60;

type Position = readonly [longitude: number, latitude: number];

const positionsOf = (wkt: string) =>
  [...wkt.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map(
    ([, x, y]): Position => [Number(x), Number(y)],
  );

const centerOf = (points: Position[]): Position => [
  points.reduce((sum, [x]) => sum + x, 0) / points.length,
  points.reduce((sum, [, y]) => sum + y, 0) / points.length,
];

const between = ([x, y]: Position, [ox, oy]: Position): [east: number, north: number] => [
  (x - ox) * M_PER_DEGREE * Math.cos(oy * RAD),
  (y - oy) * M_PER_DEGREE,
];

const distanceBetween = (a: Position, b: Position) => Math.hypot(...between(a, b));

/** 点到折线的距离，米 */
function distanceTo(point: Position, line: Position[]) {
  let nearest = Number.POSITIVE_INFINITY;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = between(line[i - 1], point);
    const [bx, by] = between(line[i], point);
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.min(1, Math.max(0, -(ax * dx + ay * dy) / Math.max(1e-9, dx * dx + dy * dy)));
    nearest = Math.min(nearest, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return nearest;
}

const metres = (text: string) => {
  const value = Number(/^(\d+(?:\.\d+)?)\s*m?$/.exec(text)?.[1]);
  return value <= MOST_M ? value : 0;
};

const GEOMETRY = '?o geo:hasGeometry/geo:asWKT ?w';
const [supports, towers, decks, roads] = await Promise.all([
  queryOsm(
    `SELECT DISTINCT ?o ?w ?s ?h WHERE { ?o key:bridge:support ?s . ${GEOMETRY} . OPTIONAL { ?o key:height ?h } FILTER(?s = "pylon" || BOUND(?h)) }`,
  ),
  queryOsm(
    `SELECT DISTINCT ?o ?w ?s ?h WHERE { ?o key:tower:type ?s . FILTER REGEX(STR(?s), "bridge", "i") ${GEOMETRY} . OPTIONAL { ?o key:height ?h } }`,
  ),
  ...['?o key:man_made "bridge"', '?o key:highway ?road'].map((kind) =>
    queryOsm(
      `SELECT DISTINCT ?o ?w ?s WHERE { ${kind} . ?o key:bridge:structure ?s . FILTER REGEX(STR(?s), "suspension|cable-stayed") ${GEOMETRY} }`,
    ),
  ),
]);

interface Leg {
  position: Position;
  outline: Position[];
  heightM: number;
}

const legs = [...supports, ...towers].flatMap(([, wkt, kind, height]): Leg[] => {
  const heightM = metres(height ?? '') || 0;
  if (kind !== 'pylon' && heightM < LEAST_M) return [];
  const outline = positionsOf(wkt);
  return [{ position: centerOf(outline), outline, heightM }];
});

/** 相距很近的几条腿合为一座；最高的在前，后面的归到它上面 */
const clusters: Leg[][] = [];
for (const leg of legs.toSorted((a, b) => b.heightM - a.heightM)) {
  const near = clusters.find(
    ([first]) => distanceBetween(first.position, leg.position) < SAME_TOWER_M,
  );
  if (near) near.push(leg);
  else clusters.push([leg]);
}

const bridges = [...decks, ...roads].map(([, wkt, structure]) => {
  const line = positionsOf(wkt);
  return { line, center: centerOf(line), stayed: structure.includes('cable-stayed') };
});

const isPier = ([highest]: Leg[]) =>
  clusters.some(
    ([other]) =>
      highest.heightM > 0 &&
      highest.heightM < TOWER_SHARE * other.heightM &&
      distanceBetween(highest.position, other.position) < NEXT_TOWER_M,
  );

const found = clusters
  .filter((cluster) => !isPier(cluster))
  .map((cluster): BridgeTower => {
    const position = centerOf(cluster.map((leg) => leg.position));
    // 有的把两条腿画成一个轮廓，因此看各个角而不是各条腿的中心
    const corners = cluster.flatMap(({ outline }) => outline);
    const spread = Math.max(...corners.map((corner) => distanceBetween(corner, position)));
    const near = bridges
      .filter(({ center }) => distanceBetween(center, position) < 5_000)
      .map(({ line, stayed }) => ({ distance: distanceTo(position, line), stayed }))
      .filter(({ distance }) => distance < SAME_BRIDGE_M)
      .toSorted((a, b) => a.distance - b.distance);
    return {
      longitude: position[0] * RAD,
      latitude: position[1] * RAD,
      heightM: Math.max(...cluster.map(({ heightM }) => heightM)),
      halfWidthM: Math.min(25, spread),
      kind: near.length === 0 ? null : near[0].stayed ? 'stayed' : 'suspension',
    };
  });
await writeFile(OUTPUT, packTowers(found));
console.log(
  `${found.length} 座桥塔，其中 ${found.filter(({ heightM }) => heightM > 0).length} 座有高度，` +
    `${found.filter(({ kind }) => kind).length} 座已知桥型`,
);
