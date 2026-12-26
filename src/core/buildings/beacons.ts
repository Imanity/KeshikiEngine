import type { Light } from '../roads/street-lamps.ts';
import { type Massing, WALL_STRIDE } from './massing.ts';
import type { ModelShape } from './model-mesh.ts';
import type { Tower } from './obstacles.ts';

/**
 * 航空障碍灯。日本航空法规定 60 m 以上的都要装；其他地方按国际民航组织附件 14，以 150 m 为界。
 * 真实的灯在哪几处没有登记，位置是示意。
 */
export const LEAST_BEACON_M = { japan: 60, elsewhere: 150 };
/** 150 m 以上的在对角装中光度的闪光灯，2000 cd，一亮一灭平均下来减半；其余为 100 cd 的长明灯 */
const TALL_M = 150;
const CANDELA = { flashing: 1000, steady: 100 };
/** 灯装在离顶端这么近的地方，米；相隔不到 APART_M 的只装一盏，灯高出楼顶 RAISED_M */
const NEAR_TOP_M = 4;
const APART_M = 8;
const RAISED_M = 1.5;
/** 楼的四角：由哪个方向看去最靠外。依次相对，前两个互为对角 */
const CORNERS = [
  [1, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
] as const;

type Solid = Pick<Massing, 'walls' | 'wallOwners'>;

/** 逐个走过各栋楼的顶点 */
function eachTop(
  { walls, wallOwners }: Solid,
  shapes: Pick<ModelShape, 'positions' | 'owners'>[],
  visit: (owner: number, x: number, y: number, z: number) => void,
) {
  wallOwners.forEach((owner, i) => {
    const [ax, ay, bx, by, , az, bz] = walls.subarray(i * WALL_STRIDE);
    visit(owner, ax, ay, az);
    visit(owner, bx, by, bz);
  });
  for (const { positions, owners } of shapes)
    owners.forEach((owner, i) => {
      visit(owner, positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]);
    });
}

/** 高塔顶上某个角的灯；只有一盏时为第 0 个 */
export const beaconCandela = (heightM: number, corner: number) =>
  heightM >= TALL_M && corner < 2 ? CANDELA.flashing : CANDELA.steady;

/** 各栋高楼顶上的灯 */
export function beaconsOn(
  massing: Solid,
  shapes: Pick<ModelShape, 'positions' | 'owners'>[],
  towers: Tower[],
  leastM: number,
): Light[] {
  const isTall = towers.map(({ heightM }) => heightM >= leastM);
  const tops = new Float32Array(towers.length).fill(Number.NEGATIVE_INFINITY);
  eachTop(massing, shapes, (owner, _x, _y, z) => {
    if (z > tops[owner]) tops[owner] = z;
  });
  const corners = new Map<number, { reach: number; at: [x: number, y: number] }[]>();
  eachTop(massing, shapes, (owner, x, y, z) => {
    if (!isTall[owner] || z < tops[owner] - NEAR_TOP_M) return;
    const known =
      corners.get(owner) ??
      CORNERS.map(() => ({ reach: Number.NEGATIVE_INFINITY, at: [x, y] as [number, number] }));
    corners.set(owner, known);
    CORNERS.forEach(([east, north], i) => {
      const reach = east * x + north * y;
      if (reach > known[i].reach) known[i] = { reach, at: [x, y] };
    });
  });
  return [...corners].flatMap(([owner, found]) => {
    const placed: [number, number][] = [];
    return found.flatMap(({ at }, i) => {
      if (placed.some(([x, y]) => Math.hypot(x - at[0], y - at[1]) < APART_M)) return [];
      placed.push(at);
      const candela = beaconCandela(towers[owner].heightM, i);
      return [{ x: at[0], y: at[1], z: tops[owner] + RAISED_M, candela, tone: 0 }];
    });
  });
}
