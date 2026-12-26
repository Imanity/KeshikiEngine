import type { Vec3 } from '../math/vec3.ts';
import { type Massing, WALL_STRIDE } from './massing.ts';

/** 分成几圈，每圈再按方位分成几块；最近的一圈总在四周，不再细分，米 */
const RINGS_M = [150, 700, 2_000];
const SLICES = 12;
const COUNT = 1 + RINGS_M.length * SLICES;

/** 坡度不超过此值的屋顶与桥面，才按高低判断看不看得见；更陡的走开几步便转为朝向眼睛 */
const GENTLE = 0.08;
/** 眼睛离原点不超过这么远时，roofHeights 才可靠，米 */
export const ROAMING_M = 400;

/** 把物体包住的球 */
export interface Bounds {
  center: Vec3;
  radiusM: number;
}

/**
 * 眼睛要到哪里才看得见，每块之中由小到大：背向原点的墙，至少要走开这么远；
 * 大致水平的屋顶与桥面，眼睛须高过它。总有可能看见的为负无穷大。米
 */
export interface Visibility {
  wallReaches: Float32Array;
  roofHeights: Float32Array;
}

/** 相邻的一片楼，在各数组中连续存放 */
export interface Sector extends Bounds {
  /** 第几面墙起，共几面 */
  walls: [first: number, count: number];
  /** 屋顶的第几个三角形起，共几个 */
  roofs: [first: number, count: number];
}

function sectorOf(x: number, y: number) {
  const distance = Math.hypot(x, y);
  const ring = RINGS_M.findLastIndex((from) => distance >= from);
  if (ring < 0) return 0;
  const slice = Math.floor(((Math.atan2(x, y) / (2 * Math.PI) + 1) % 1) * SLICES);
  return 1 + ring * SLICES + Math.min(SLICES - 1, slice);
}

/** 先按所属的块、块内再按 values 由小到大排好；order 为各项原来的序号，starts 为每块由哪里开始 */
function arrange(values: Float32Array, sectorAt: (i: number) => number) {
  const count = values.length;
  const sectors = Uint8Array.from({ length: count }, (_, i) => sectorAt(i));
  const starts = new Uint32Array(COUNT + 1);
  for (const sector of sectors) starts[sector + 1]++;
  for (let i = 0; i < COUNT; i++) starts[i + 1] += starts[i];
  const next = starts.slice();
  const order = new Uint32Array(count);
  sectors.forEach((sector, i) => {
    order[next[sector]++] = i;
  });
  for (let i = 0; i < COUNT; i++)
    order.subarray(starts[i], starts[i + 1]).sort((a, b) => values[a] - values[b]);
  return { order, starts, values: pick(values, order, 1) };
}

/** 眼睛走开多远才看得见这面墙；朝向原点的为负 */
function reachOf(walls: Float32Array, at: number) {
  const [ax, ay, bx, by] = walls.subarray(at, at + 4);
  // 墙的外侧在前进方向的右边
  return (ax * (by - ay) - ay * (bx - ax)) / Math.max(1e-6, Math.hypot(bx - ax, by - ay));
}

/** 大致水平而朝上的面，眼睛须高过多少才看得见；其余的不论在哪里都可能看见 */
function levelOf(roofs: Float32Array, normals: Int8Array, i: number) {
  if (normals[12 * i + 2] <= 0) return Number.NEGATIVE_INFINITY;
  const [ax, ay, az, bx, by, bz, cx, cy, cz] = roofs.subarray(9 * i, 9 * i + 9);
  const [ux, uy, uz, vx, vy, vz] = [bx - ax, by - ay, bz - az, cx - ax, cy - ay, cz - az];
  const across = ux * vy - uy * vx;
  // 每向东、向北一米升高多少
  const [east, north] = [(vy * uz - uy * vz) / across, (ux * vz - vx * uz) / across];
  const slope = Math.hypot(east, north);
  if (!(slope < GENTLE)) return Number.NEGATIVE_INFINITY;
  return az - east * ax - north * ay - slope * ROAMING_M;
}

/** 由 first 起的 count 项中，不超过 limit 的有几项；values 在其中由小到大 */
export function countWithin(values: Float32Array, [first, count]: [number, number], limit: number) {
  let [low, high] = [0, count];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (values[first + middle] <= limit) low = middle + 1;
    else high = middle;
  }
  return low;
}

function pick<T extends Float32Array | Uint32Array | Uint8Array | Int8Array>(
  data: T,
  order: Uint32Array,
  stride: number,
) {
  const picked = data.slice() as T;
  order.forEach((from, to) => {
    for (let i = 0; i < stride; i++) picked[to * stride + i] = data[from * stride + i];
  });
  return picked;
}

/** 边读边扩大的长方体 */
class Box {
  private readonly low = [1, 1, 1].map(() => Number.POSITIVE_INFINITY);
  private readonly high = [1, 1, 1].map(() => Number.NEGATIVE_INFINITY);

  add(x: number, y: number, z: number) {
    const { low, high } = this;
    low[0] = Math.min(low[0], x);
    low[1] = Math.min(low[1], y);
    low[2] = Math.min(low[2], z);
    high[0] = Math.max(high[0], x);
    high[1] = Math.max(high[1], y);
    high[2] = Math.max(high[2], z);
  }

  finish(): Bounds {
    const { low, high } = this;
    if (low[0] > high[0]) return { center: [0, 0, 0], radiusM: 0 };
    return {
      center: low.map((value, i) => (value + high[i]) / 2) as Vec3,
      radiusM: Math.hypot(...low.map((value, i) => high[i] - value)) / 2,
    };
  }
}

export function boundsOf(positions: ArrayLike<number>) {
  const box = new Box();
  for (let i = 0; i < positions.length; i += 3)
    box.add(positions[i], positions[i + 1], positions[i + 2]);
  return box.finish();
}

/** 把墙与屋顶按所在的方位、远近重新排列，画面以外的整块都不必画 */
export function bySector(massing: Massing): Massing & Visibility & { sectors: Sector[] } {
  const { walls, roofs, roofNormals } = massing;
  const reaches = Float32Array.from({ length: walls.length / WALL_STRIDE }, (_, i) =>
    reachOf(walls, i * WALL_STRIDE),
  );
  const levels = Float32Array.from({ length: roofs.length / 9 }, (_, i) =>
    levelOf(roofs, roofNormals, i),
  );
  const wall = arrange(reaches, (i) => {
    const at = i * WALL_STRIDE;
    return sectorOf((walls[at] + walls[at + 2]) / 2, (walls[at + 1] + walls[at + 3]) / 2);
  });
  const roof = arrange(levels, (i) => {
    const at = i * 9;
    return sectorOf(
      (roofs[at] + roofs[at + 3] + roofs[at + 6]) / 3,
      (roofs[at + 1] + roofs[at + 4] + roofs[at + 7]) / 3,
    );
  });
  const sorted = {
    walls: pick(walls, wall.order, WALL_STRIDE),
    wallTints: pick(massing.wallTints, wall.order, 4),
    wallOwners: pick(massing.wallOwners, wall.order, 1),
    roofs: pick(roofs, roof.order, 9),
    // 每个顶点四个字节
    roofNormals: pick(roofNormals, roof.order, 12),
    roofTints: pick(massing.roofTints, roof.order, 12),
    wallReaches: wall.values,
    roofHeights: roof.values,
  };
  const sectors = Array.from({ length: COUNT }, (_, i): Sector => {
    const range = ({ starts }: typeof wall): [number, number] => [
      starts[i],
      starts[i + 1] - starts[i],
    ];
    const [ownWalls, ownRoofs] = [range(wall), range(roof)];
    const box = new Box();
    for (let j = 0; j < ownWalls[1]; j++) {
      const at = (ownWalls[0] + j) * WALL_STRIDE;
      const [ax, ay, bx, by, low, startHigh, endHigh] = sorted.walls.subarray(at, at + 7);
      box.add(ax, ay, low);
      box.add(bx, by, Math.max(startHigh, endHigh));
    }
    for (let at = 9 * ownRoofs[0]; at < 9 * (ownRoofs[0] + ownRoofs[1]); at += 3)
      box.add(sorted.roofs[at], sorted.roofs[at + 1], sorted.roofs[at + 2]);
    return { walls: ownWalls, roofs: ownRoofs, ...box.finish() };
  }).filter((sector) => sector.walls[1] + sector.roofs[1] > 0);
  return { ...sorted, sectors };
}
