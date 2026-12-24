import { FACADE, type Massing, WALL_STRIDE } from './massing.ts';
import type { ModelShape } from './model-mesh.ts';

/** 每 1/16° 一列：月亮移过一列约 15 秒，数公里外的塔尖也不会显得太宽 */
export const COLUMNS = 5760;
const COLUMN_WIDTH = (2 * Math.PI) / COLUMNS;
const NOTHING = -Math.PI / 2;

/** 四周建筑的轮廓，由正北向东逐列排列，每列记下看上去最高的一栋 */
export interface Silhouette {
  /** 最高的建筑有多高，弧度；没有建筑处为 −90° */
  tops: Float32Array;
  /** 它的墙脚有多高，弧度 */
  bottoms: Float32Array;
  /** 它有多远，米 */
  distances: Float32Array;
  /** 朝着机位的那面墙，外侧所对的方位，弧度 */
  facings: Float32Array;
  /** 它是否为玻璃幕墙的高楼，0 或 1 */
  curtains: Uint8Array;
  /** 是哪一栋，见 Block.owner */
  owners: Uint32Array;
}

/** 某方位在第几列 */
export const columnAt = (azimuth: number) => {
  const column = Math.floor(azimuth / COLUMN_WIDTH);
  return ((column % COLUMNS) + COLUMNS) % COLUMNS;
};

/** 一条棱的两端，以机位的地面为原点：东、北、上，米 */
type End = [x: number, y: number, z: number];

/** 逐条棱描出轮廓。立体上看去最高的地方总在棱上 */
class Outline {
  private readonly silhouette: Silhouette = {
    tops: new Float32Array(COLUMNS).fill(NOTHING),
    bottoms: new Float32Array(COLUMNS).fill(NOTHING),
    distances: new Float32Array(COLUMNS),
    facings: new Float32Array(COLUMNS),
    curtains: new Uint8Array(COLUMNS),
    owners: new Uint32Array(COLUMNS),
  };

  constructor(private readonly eyeHeightM: number) {}

  /** facing 为所在的面朝向的方位，ground 为墙脚的高度 */
  add(
    [ax, ay, az]: End,
    [bx, by, bz]: End,
    facing: number,
    ground: number,
    curtain: boolean,
    owner: number,
  ) {
    const { tops, bottoms, distances, facings, curtains, owners } = this.silhouette;
    const raise = (column: number, distance: number, top: number) => {
      const c = ((column % COLUMNS) + COLUMNS) % COLUMNS;
      const altitude = Math.atan2(top - this.eyeHeightM, distance);
      if (altitude <= tops[c]) return;
      tops[c] = altitude;
      bottoms[c] = Math.atan2(ground - this.eyeHeightM, distance);
      distances[c] = distance;
      facings[c] = facing;
      curtains[c] = Number(curtain);
      owners[c] = owner;
    };
    const cross = ax * by - ay * bx;
    const start = Math.atan2(ax, ay) / COLUMN_WIDTH;
    const turn = Math.atan2(-cross, ax * bx + ay * by) / COLUMN_WIDTH;
    const [from, to] = turn > 0 ? [start, start + turn] : [start + turn, start];
    // 远处的一面墙、近乎竖直的塔尖不足一列宽，仍要算上
    if (to - from < 1)
      raise(
        Math.floor((from + to) / 2),
        Math.hypot((ax + bx) / 2, (ay + by) / 2),
        Math.max(az, bz),
      );
    const [dx, dy] = [bx - ax, by - ay];
    for (let column = Math.ceil(from - 0.5); column + 0.5 <= to; column++) {
      const azimuth = (column + 0.5) * COLUMN_WIDTH;
      const [toEast, toNorth] = [Math.sin(azimuth), Math.cos(azimuth)];
      const distance = cross / (toEast * dy - toNorth * dx);
      const along =
        ((distance * toEast - ax) * dx + (distance * toNorth - ay) * dy) / (dx ** 2 + dy ** 2);
      raise(column, distance, az + along * (bz - az));
    }
  }

  /** 墙面的顶边；墙面的坐标以机位的地面为原点 */
  addWalls({ walls, wallTints, wallOwners }: Walls) {
    for (let i = 0; i < walls.length; i += WALL_STRIDE) {
      const [ax, ay, bx, by, , topA, topB] = walls.subarray(i, i + 7);
      const index = i / WALL_STRIDE;
      // 看得见的是朝着机位的一侧
      const outward = ax * by - ay * bx > 0 ? -1 : 1;
      this.add(
        [ax, ay, topA],
        [bx, by, topB],
        Math.atan2(outward * (by - ay), outward * (ax - bx)),
        walls[i + 10],
        wallTints[index * 4 + 3] === FACADE.curtain,
        wallOwners[index],
      );
    }
  }

  /** grounds 为各栋楼的地面高度 */
  addModel({ positions, normals, tints, owners, indices }: ModelShape, grounds: number[]) {
    for (let i = 0; i < indices.length; i += 3) {
      const corners = [...indices.subarray(i, i + 3)];
      const ends = corners.map((c) => [...positions.subarray(3 * c, 3 * c + 3)] as End);
      const [first] = corners;
      const owner = owners[first];
      let [east, north] = normals.subarray(4 * first);
      const [x, y] = ends[0];
      if (Math.abs(normals[4 * first + 2]) > Math.hypot(east, north)) [east, north] = [-x, -y];
      else if (east * x + north * y > 0) [east, north] = [-east, -north];
      const facing = Math.atan2(east, north);
      const curtain = tints[4 * first + 3] === FACADE.curtain;
      for (let k = 0; k < 3; k++)
        this.add(ends[k], ends[(k + 1) % 3], facing, grounds[owner], curtain, owner);
    }
  }

  finish() {
    return this.silhouette;
  }
}

type Walls = Pick<Massing, 'walls' | 'wallTints' | 'wallOwners'>;

export function silhouetteOf(
  eyeHeightM: number,
  walls: Walls,
  models: { shapes: ModelShape[]; grounds: number[] } | null = null,
) {
  const outline = new Outline(eyeHeightM);
  outline.addWalls(walls);
  for (const shape of models?.shapes ?? []) outline.addModel(shape, models?.grounds ?? []);
  return outline.finish();
}

/** 某方位上建筑的高度，弧度；没有建筑时为 −90° */
export const silhouetteAltitude = (silhouette: Silhouette | null | undefined, azimuth: number) =>
  silhouette ? silhouette.tops[columnAt(azimuth)] : NOTHING;
