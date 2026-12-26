import { eastNorthOf } from '../terrain/geodesy.ts';
import {
  fromMercator,
  type MapWindow,
  metersPerPixel,
  positionIn,
  toMercator,
  worldSize,
} from '../terrain/mercator.ts';
import { type CanopyHeight, CROWN_REACH_M, STAND_REACH_M, type TreeCover } from './canopy.ts';
import type { ForestType } from './forest-type.ts';
import { BROADLEAF, CONIFER } from './tree-shape.ts';

/*
 * 树的位置、粗细与树种都是示意：数据只给出哪里是树林、林冠大致多高、附近以哪类树为主。
 * 树种在以全球为准的格子里，因此换个机位、下次再来，同一处仍是同一棵。
 */

/** 近处的树相距多远，米：每公顷约 330 棵，与成熟林相当 */
const SPACING_M = 5.5;
/** 远处只立较大的树冠，相距更远，也更宽 */
const FAR_SPACING_M = 11;
const FAR_WIDENING = 1.45;
/** 高矮参差：以林冠的高度为 1 */
const HEIGHTS = [0.68, 1.06] as const;
/** 树种成片：这么大的一片里多是同一种，米 */
const CLUMP_M = 70;
/** 四周这么远以内有多少树，决定它长成密林还是孤树的样子，林地图的格 */
const NEIGHBOURS = 3;

/** 每棵树的各项数值；坐标以机位为原点，向东、向北，米 */
export const TREE_STRIDE = 8;
export const TREE = {
  east: 0,
  north: 1,
  heightM: 2,
  /** 树根比画出的地面低多少，米：地面或许已经抬到林冠的高度，见 canopyLift */
  sunkM: 3,
  /** 树种，见 tree-shape.ts */
  kind: 4,
  /** 四周的树占多少，0–1：1 为密林，0 为孤树 */
  crowding: 5,
  /** 相对一般的宽度 */
  width: 6,
  /** 0–1 的随机数：转向与深浅 */
  chance: 7,
} as const;

export interface Stand {
  /** 坐标的原点 */
  latitude: number;
  longitude: number;
  cover: TreeCover;
  heightAt: CanopyHeight;
  type: ForestType;
  /** 地面抬高了多少，见 canopyLift，及其所在的窗口 */
  lift: Float32Array;
  liftWindow: MapWindow;
  /** 高程中已经含有的树冠的高度，米 */
  includedM: number;
  /** 墨卡托地图上某处（0–1）是否为路面或楼，见 clearing.ts */
  isCleared: (x: number, y: number) => boolean;
  /** 影像在林地图某格处的颜色，红、绿、蓝 */
  colorAt: (column: number, row: number) => ArrayLike<number>;
}

/** 由格子的编号得到 0–1 的随机数；salt 不同则互不相关 */
export function chanceAt(x: number, y: number, salt: number) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(salt, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

/** 平缓变化的随机数，0–1；坐标每增加 1 换一片 */
function patchiness(x: number, y: number) {
  const [x0, y0] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - x0, y - y0].map((f) => f * f * (3 - 2 * f));
  const at = (i: number, j: number) => chanceAt(x0 + i, y0 + j, 7);
  return (
    (1 - fy) * ((1 - fx) * at(0, 0) + fx * at(1, 0)) + fy * ((1 - fx) * at(0, 1) + fx * at(1, 1))
  );
}

const sampleLift = (lift: Float32Array, { size }: MapWindow, x: number, y: number) => {
  const [x0, y0] = [Math.floor(x - 0.5), Math.floor(y - 0.5)];
  if (x0 < 0 || y0 < 0 || x0 >= size - 1 || y0 >= size - 1) return 0;
  const [fx, fy, i] = [x - 0.5 - x0, y - 0.5 - y0, y0 * size + x0];
  return (
    (1 - fy) * ((1 - fx) * lift[i] + fx * lift[i + 1]) +
    fy * ((1 - fx) * lift[i + size] + fx * lift[i + size + 1])
  );
};

interface Tree {
  isDeciduous: boolean;
  /** 各项数值，见 TREE */
  values: number[];
  color: ArrayLike<number>;
  awayM: number;
  /** 所在之处的林冠高度，米 */
  canopyM: number;
}

/** 在林地里种下一棵棵树，由近到远排列 */
export function plant(stand: Stand) {
  const near = plantRing(stand, SPACING_M, 0, STAND_REACH_M);
  const trees = [...near, ...plantRing(stand, FAR_SPACING_M, STAND_REACH_M, CROWN_REACH_M)];
  const inside = meanColor(trees.filter(({ values }) => values[TREE.crowding] === 1));
  const tints = new Uint8Array(4 * trees.length);
  trees.forEach(({ color, values, isDeciduous }, i) => {
    // 林缘的影像混进了空地与屋顶的颜色，改取林中的平均
    const own = inside ? values[TREE.crowding] ** 2 : 1;
    for (let c = 0; c < 3; c++) tints[4 * i + c] = own * color[c] + (1 - own) * (inside?.[c] ?? 0);
    tints[4 * i + 3] = isDeciduous ? 255 : 0;
  });
  return {
    trees: Float32Array.from(trees.flatMap(({ values }) => values)),
    /** 每棵树的颜色：影像在该处的红、绿、蓝；阔叶树冬天落叶的，第四项为 255 */
    tints,
    /** 前面这么多棵在近处，此后的只画树冠 */
    nearCount: near.length,
    /** 近处的林冠平均多高，米；近处没有树时为 null */
    heightM: near.length ? near.reduce((sum, { canopyM }) => sum + canopyM, 0) / near.length : null,
  };
}

const meanColor = (trees: Tree[]) =>
  trees.length === 0
    ? null
    : [0, 1, 2].map((c) => trees.reduce((sum, { color }) => sum + color[c], 0) / trees.length);

function plantRing(stand: Stand, spacingM: number, fromM: number, toM: number) {
  const { latitude, longitude, cover, lift, liftWindow, includedM } = stand;
  // 格子的大小随纬度分段，附近的机位便用同一套
  const band = (Math.round((latitude * 180) / Math.PI) * Math.PI) / 180;
  const cells = Math.round((metersPerPixel(band, 0) * worldSize(0)) / spacingM);
  const [centerX, centerY] = toMercator(latitude, longitude);
  const metersPerCell = (metersPerPixel(latitude, 0) * worldSize(0)) / cells;
  const reach = Math.ceil(toM / metersPerCell) + 1;
  const [middleX, middleY] = [Math.floor(centerX * cells), Math.floor(centerY * cells)];
  const locate = eastNorthOf({ latitude, longitude });
  const trees: Tree[] = [];
  for (let j = middleY - reach; j <= middleY + reach; j++)
    for (let i = middleX - reach; i <= middleX + reach; i++) {
      const random = (salt: number) => chanceAt(i, j, salt);
      const x = (i + 0.1 + 0.8 * random(1)) / cells;
      const y = (j + 0.1 + 0.8 * random(2)) / cells;
      const [column, row] = positionIn(cover.window, x, y);
      if (!treesAt(cover, column, row)) continue;
      const [east, north] = locate(pointAt(x, y));
      const awayM = Math.hypot(east, north);
      if (awayM < fromM || awayM >= toM || stand.isCleared(x, y)) continue;
      const clump = patchiness((i * spacingM) / CLUMP_M, (j * spacingM) / CLUMP_M);
      const isConifer = 0.6 * clump + 0.4 * random(3) < 0.5 + 1.1 * (stand.type.conifer - 0.5);
      const height = HEIGHTS[0] + (HEIGHTS[1] - HEIGHTS[0]) * Math.sqrt(random(4));
      const widening = fromM > 0 ? FAR_WIDENING : 1;
      const canopyM = stand.heightAt(column, row);
      const values = [
        east,
        north,
        height * canopyM,
        includedM + sampleLift(lift, liftWindow, ...positionIn(liftWindow, x, y)),
        isConifer ? CONIFER : BROADLEAF,
        crowdingAt(cover, column, row),
        widening * (0.85 + 0.35 * random(5)),
        random(6),
      ];
      const isDeciduous = random(8) < stand.type.deciduous;
      trees.push({ values, color: stand.colorAt(column, row), isDeciduous, awayM, canopyM });
    }
  trees.sort((a, b) => a.awayM - b.awayM);
  return trees;
}

const pointAt = (x: number, y: number) => {
  const [latitude, longitude] = fromMercator(x, y);
  return { latitude, longitude };
};

function treesAt({ window: { size }, trees }: TreeCover, column: number, row: number) {
  const [x, y] = [Math.floor(column), Math.floor(row)];
  return x >= 0 && y >= 0 && x < size && y < size && trees[y * size + x] === 1;
}

/** 四周是树林的比例 */
export function crowdingAt(cover: TreeCover, column: number, row: number, reach = NEIGHBOURS) {
  let sum = 0;
  for (let y = -reach; y <= reach; y++)
    for (let x = -reach; x <= reach; x++) sum += Number(treesAt(cover, column + x, row + y));
  return sum / (2 * reach + 1) ** 2;
}
