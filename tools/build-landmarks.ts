/**
 * 由 landmarks/ 中的登记与 Blender 导出的 GLB 生成地标的精细模型：
 * 形体在 public/data/landmarks/，目录在 src/core/buildings/landmarks.json。流程见 docs/landmarks.md。
 * 可以只给出几座的名称，其余的在目录中保持不变，也就不需要它们的 GLB。
 */
import { glob, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import type {
  Landmark,
  LandmarkDeck,
  LandmarkPart,
  Shore,
} from '../src/core/buildings/landmark.ts';
import { packLandmark } from '../src/core/buildings/landmark-file.ts';
import { hullOf } from '../src/core/buildings/outline.ts';
import type { Vec3 } from '../src/core/math/vec3.ts';
import { temperatureToLinearRgb } from '../src/core/photometry/star-color.ts';
import { luminanceOf } from '../src/core/photometry/units.ts';
import { type GlbNode, readNodes } from './glb.ts';

const ROOT = join(import.meta.dirname, '..');
const RECIPES = join(ROOT, 'landmarks');
const SOURCES = join(ROOT, '.cache/landmarks');
const OUTPUT = join(ROOT, 'public/data/landmarks');
const CATALOG = join(ROOT, 'src/core/buildings/landmarks.json');

/** 一座地标的登记，各项的含义见 docs/landmarks.md */
interface Recipe {
  name: string;
  /** 度 */
  latitude: number;
  longitude: number;
  heightM: number;
  foundationM: number;
  /** 模型中正对坐标的一点，米 */
  center: [east: number, north: number];
  yawDegrees: number;
  /** 以下按构件或材质的名称登记 */
  omit: string[];
  glass: string[];
  /** 叶簇，只有树才登记；登记的树高不计它们 */
  leaves?: string[];
  /** 树长叶与落叶的日子，见 landmark.ts */
  leafDates?: { out: string; fall: string };
  lamps: Lamp[];
  /** 立在海中的礁石：从地形、岸线与林地中去掉地图上的同一座 */
  sea?: true;
  /** 陆上的山头：原点在海平面上，见 landmark.ts */
  hill?: true;
  /** 占地以外这么远以内不长树，米 */
  clearM?: number;
  /** 实测的地面海拔，米；高程数据抹平了所在的小丘时才登记 */
  groundM?: number;
  /** 脚下的地由另一座地标的模型画出，地形不必为它抬高 */
  onModel?: true;
  /** 四周没有树的几块空地，见 landmark.ts */
  clearings?: [number, number][][];
  /** 地图上还画着、其实已经拆掉的房子，见 landmark.ts */
  demolished?: [number, number][];
  /** 岸上实测的海拔，由 shore.py 写入 */
  shore?: Shore;
  /** 模型自带的桥面，坐标与模型相同 */
  deck?: LandmarkDeck;
  /** 长在岸上的构件或材质，不算作占地：否则礁石与它们之间的沙滩也会削成海 */
  ashore?: string[];
}

/** 颜色以色温或线性 RGB 的比例登记 */
interface Lamp {
  on: string[];
  lux: number;
  kelvin?: number;
  rgb?: Vec3;
  aboveM?: number;
  allNight?: true;
}

/** 模型的坐标为东、北、上，但 glTF 以 y 轴朝上。加零把 −0 化为 0，成品才逐字节不变 */
const upright = ([x, y, z]: Iterable<number>) => [x + 0, -(z + 0), y + 0];

function turnBy(yawDegrees: number) {
  const yaw = (yawDegrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  return (x: number, y: number) => [cos * x - sin * y, sin * x + cos * y];
}

/** 名称或材质列在其中 */
const isListed = ({ name, material }: GlbNode, names: string[] = []) =>
  names.includes(name) || names.includes(material);

/** 缩放到登记的高度，并转到真北 */
function place(nodes: GlbNode[], { heightM, foundationM, center, yawDegrees, leaves }: Recipe) {
  const solid = nodes.filter((node) => !isListed(node, leaves));
  const heights = solid.flatMap(({ positions }) => {
    let [lowest, highest] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (let i = 1; i < positions.length; i += 3) {
      lowest = Math.min(lowest, positions[i]);
      highest = Math.max(highest, positions[i]);
    }
    return [lowest, highest];
  });
  const lowest = Math.min(...heights);
  const scale = (heightM + foundationM) / (Math.max(...heights) - lowest);
  // 以实测建模的本该不缩放：差千分之几，几百米外就偏出一两米
  if (Math.abs(scale - 1) > 0.002) console.log(`  按登记的总高缩放为 ${scale.toFixed(4)} 倍`);
  const turn = turnBy(yawDegrees);
  const vertices: number[] = [];
  const indices: number[] = [];
  for (const node of nodes) {
    const first = vertices.length / 6;
    for (let i = 0; i < node.positions.length; i += 3) {
      const [x, y, z] = upright(node.positions.subarray(i, i + 3));
      const normal = upright(node.normals.subarray(i, i + 3));
      const length = Math.hypot(...normal);
      const [nx, ny, nz] = normal.map((value) => value / length);
      vertices.push(
        ...turn((x - center[0]) * scale, (y - center[1]) * scale),
        (z - lowest) * scale - foundationM,
        ...turn(nx, ny),
        nz,
      );
    }
    for (const index of node.indices) indices.push(first + index);
  }
  return inOrderOfUse(vertices, indices);
}

/** 按用到的先后重排顶点，压缩后更小；各构件的顶点仍连在一起 */
function inOrderOfUse(vertices: number[], indices: number[]) {
  const renumbered = new Map<number, number>();
  for (const index of indices) if (!renumbered.has(index)) renumbered.set(index, renumbered.size);
  const ordered = [...renumbered.keys()].flatMap((old) => vertices.slice(6 * old, 6 * old + 6));
  return {
    vertices: Float32Array.from(ordered),
    indices: Uint32Array.from(indices, (index) => renumbered.get(index) as number),
  };
}

/** 桥面的中线，转到真北 */
function deckOf({ deck, center, yawDegrees }: Recipe): Pick<Landmark, 'deck'> {
  if (!deck) return {};
  const turn = turnBy(yawDegrees);
  const line = deck.line.map(
    ([x, y, z]) => [...turn(x - center[0], y - center[1]).map(round), z] as Vec3,
  );
  return { deck: { ...deck, line } };
}

/** 照度，lx，线性 RGB */
function lampColor({ lux, kelvin, rgb }: Lamp) {
  const color = rgb ?? temperatureToLinearRgb(kelvin as number);
  const scale = lux / luminanceOf(color);
  return color.map((value) => Math.round(value * scale)) as Vec3;
}

const round = (value: number) => Math.round(value * 1e4) / 1e4;

function partOf(node: GlbNode, { glass, leaves, lamps }: Recipe): LandmarkPart {
  const lamp = lamps.find(({ on }) => isListed(node, on));
  return {
    vertices: node.positions.length / 3,
    color: node.color.map(round) as Vec3,
    ...(isListed(node, glass) && { glass: true }),
    ...(isListed(node, leaves) && { leaves: true }),
    ...(lamp && { lamp: lampColor(lamp) }),
    ...(lamp?.aboveM && { litAboveM: lamp.aboveM }),
    ...(lamp?.allNight && { allNight: true }),
  };
}

/** 占地；没有要让开的，不必登记 */
function groundOf(
  vertices: Float32Array,
  nodes: GlbNode[],
  { sea, hill, clearM = 0, clearings, demolished, groundM, onModel, shore, ashore = [] }: Recipe,
): Pick<Landmark, 'ground'> {
  if (!sea && !hill && !clearM && !clearings && !demolished && groundM === undefined && !shore)
    return {};
  const counted = nodes.flatMap(({ name, material, positions }) =>
    Array<boolean>(positions.length / 3).fill(!ashore.includes(name) && !ashore.includes(material)),
  );
  // 先取整再求凸包，免得取整后出现重合的点
  const positions = vertices
    .filter((_, i) => i % 6 < 3 && counted[Math.floor(i / 6)])
    .map(Math.round);
  const outline = hullOf(positions).map(({ x, y }): [number, number] => [x, y]);
  return {
    ground: {
      outline,
      ...(sea && { sea }),
      ...(hill && { hill }),
      clearM,
      ...(clearings && { clearings }),
      ...(demolished && { demolished }),
      ...(groundM !== undefined && { groundM }),
      ...(onModel && { onModel }),
      ...(shore && { shore }),
    },
  };
}

const only = process.argv.slice(2);
const catalog: Landmark[] = only.length
  ? (JSON.parse(await readFile(CATALOG, 'utf8')) as Landmark[]).filter(
      ({ id }) => !only.includes(id),
    )
  : [];
await mkdir(OUTPUT, { recursive: true });
for await (const path of glob(only.length ? only.map((id) => `${id}.json`) : '*.json', {
  cwd: RECIPES,
})) {
  const id = basename(path, '.json');
  const recipe = JSON.parse(await readFile(join(RECIPES, path), 'utf8')) as Recipe;
  const all = readNodes(await readFile(join(SOURCES, `${id}.glb`)));
  const names = new Set(all.flatMap(({ name, material }) => [name, material]));
  const { omit, glass, leaves = [], lamps, ashore = [] } = recipe;
  const listed = [omit, glass, leaves, ashore, ...lamps.map(({ on }) => on)].flat();
  const unknown = listed.filter((name) => !names.has(name));
  if (unknown.length > 0) throw new Error(`${id} 没有这些构件：${unknown.join('、')}`);

  const nodes = all.filter(({ name }) => !omit.includes(name));
  const { vertices, indices } = place(nodes, recipe);
  await writeFile(
    join(OUTPUT, `${id}.bin`),
    gzipSync(packLandmark(vertices, indices), { level: 9 }),
  );
  const { name, latitude, longitude, heightM, leafDates } = recipe;
  const parts = nodes.map((node) => partOf(node, recipe));
  const ground = groundOf(vertices, nodes, recipe);
  const leafing = leafDates && { leafDates };
  const extra = { ...leafing, ...deckOf(recipe), ...ground };
  catalog.push({ id, name, latitude, longitude, heightM, parts, ...extra });
  console.log(`${id}：${indices.length / 3} 个三角形，${parts.length} 个构件`);
}
catalog.sort((a, b) => a.id.localeCompare(b.id));
await writeFile(CATALOG, `${JSON.stringify(catalog, null, 2)}\n`);
