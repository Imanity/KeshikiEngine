import { GrowingArray } from '../math/growing-array.ts';
import type { Point } from '../photometry/pollution-atlas.ts';
import { curvatureRadii, FLATTENING } from '../terrain/geodesy.ts';
import { LONGEST_ARC, NORMAL_SCALE } from './massing.ts';

/** 城市模型中的一组三角形，一般包含许多栋楼 */
export interface ModelMesh {
  positions: Float32Array;
  /** 朝外的法线；没有给出时由三角形求得 */
  normals?: Float32Array;
  /** 没有贴图时为 null */
  uvs: Float32Array | null;
  /** 每个顶点属于第几栋 */
  features: ArrayLike<number>;
  indices: Uint32Array;
}

/** 其中一栋楼的大小与位置，坐标以机位为原点，米 */
export interface Solid {
  west: number;
  east: number;
  south: number;
  north: number;
  bottom: number;
  top: number;
  /** 俯视所占的面积，m² */
  areaM2: number;
  volumeM3: number;
  /** 机位在楼里 */
  aroundEye: boolean;
}

/** 一栋楼怎样画：放在哪里、窗与墙的样子 */
export interface Placement {
  /** 俯视的中心 */
  center: [x: number, y: number];
  /** 沿竖直方向移动这么多，才与地形一致，米 */
  raiseM: number;
  /** 移动后的底面与地面的高度，相对机位地面，米；底面悬空时，墙脚向下延伸到地面 */
  baseM: number;
  groundM: number;
  /** 层高与窗的间距，米 */
  floorM: number;
  bayM: number;
  /** 0–1，决定窗的宽窄与哪些窗亮着 */
  seed: number;
  /** 外墙与屋顶的平均反照率，以及外墙样式，0–255 */
  tint: number[];
  roofTint: number[];
  /** 夜间照明的照度，与照到多高以上，0–255，见 landmark.ts；一份形体中须都有或都没有 */
  glow?: number[];
  owner: number;
}

/** 可以直接绘制的形体 */
export interface ModelShape {
  positions: Float32Array;
  normals: Int8Array;
  uvs: Float32Array;
  /** 第几扇窗、第几层；层高，米；随机数 */
  panes: Float32Array;
  tints: Uint8Array;
  /** 夜间照明，见 Placement.glow；没有时为空 */
  glows: Uint8Array;
  indices: Uint32Array;
  /** 每个顶点属于哪一栋楼 */
  owners: Uint32Array;
}

/** 地心坐标 → 机位处的东、北、上；机位取椭球面上的一点 */
export function eastNorthUpOf({ latitude, longitude }: Point) {
  const [sinLat, cosLat] = [Math.sin(latitude), Math.cos(latitude)];
  const [sinLon, cosLon] = [Math.sin(longitude), Math.cos(longitude)];
  const { primeVertical: n } = curvatureRadii(latitude);
  const e2 = FLATTENING * (2 - FLATTENING);
  const from = [n * cosLat * cosLon, n * cosLat * sinLon, n * (1 - e2) * sinLat];
  const turn = (x: number, y: number, z: number): [number, number, number] => [
    y * cosLon - x * sinLon,
    z * cosLat - (x * cosLon + y * sinLon) * sinLat,
    z * sinLat + (x * cosLon + y * sinLon) * cosLat,
  ];
  const place = ([x, y, z]: number[]) => turn(x - from[0], y - from[1], z - from[2]);
  return { place, turn };
}

/** 把解码所得的坐标换成以机位为原点的；center 为原来的原点，地心坐标 */
export function moveToSite({ positions }: ModelMesh, center: number[], site: Point) {
  const { place, turn } = eastNorthUpOf(site);
  const origin = place(center);
  for (let i = 0; i < positions.length; i += 3) {
    // glTF 以 y 轴朝上，3D Tiles 约定绕 x 轴转 90° 后为地心坐标
    const at = turn(positions[i], -positions[i + 2], positions[i + 1]);
    positions.set([at[0] + origin[0], at[1] + origin[1], at[2] + origin[2]], i);
  }
}

/** 三角形俯视的有向面积的两倍，以及机位是否在它以内 */
export function planOf(positions: Float32Array, a: number, b: number, c: number) {
  const [ax, ay] = [positions[3 * a], positions[3 * a + 1]];
  const [bx, by] = [positions[3 * b], positions[3 * b + 1]];
  const [cx, cy] = [positions[3 * c], positions[3 * c + 1]];
  const [p, q, r] = [ax * by - ay * bx, bx * cy - by * cx, cx * ay - cy * ax];
  return { twice: p + q + r, inside: (p > 0 && q > 0 && r > 0) || (p < 0 && q < 0 && r < 0) };
}

/**
 * 三角形外侧的单位法线与面积，m²。数据中自带的法线有的并不均匀，同一面墙上的窗会错开；
 * 三角形由外侧看去是逆时针（实测按面积计 99.97% 如此，其余几乎都是碎片），因此由顶点求得。
 */
export function facingOf(positions: Float32Array, a: number, b: number, c: number) {
  const side = (corner: number, k: number) => positions[3 * corner + k] - positions[3 * a + k];
  const [ux, uy, uz] = [side(b, 0), side(b, 1), side(b, 2)];
  const [vx, vy, vz] = [side(c, 0), side(c, 1), side(c, 2)];
  const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const length = Math.hypot(x, y, z) || 1;
  return { normal: [x / length, y / length, z / length], areaM2: length / 2 };
}

/** 三角形朝外的法线；个别三角形的顶点顺序与数据给出的法线相反，以后者为准 */
function outwardOf({ positions, normals }: ModelMesh, a: number, b: number, c: number) {
  const { normal } = facingOf(positions, a, b, c);
  if (!normals) return normal;
  const along = normal.reduce(
    (sum, value, k) => sum + value * (normals[3 * a + k] + normals[3 * b + k] + normals[3 * c + k]),
    0,
  );
  return along < 0 ? normal.map((value) => -value) : normal;
}

const emptySolid = (): Solid => ({
  west: Number.POSITIVE_INFINITY,
  east: Number.NEGATIVE_INFINITY,
  south: Number.POSITIVE_INFINITY,
  north: Number.NEGATIVE_INFINITY,
  bottom: Number.POSITIVE_INFINITY,
  top: Number.NEGATIVE_INFINITY,
  areaM2: 0,
  volumeM3: 0,
  aroundEye: false,
});

/** 各栋楼的大小与位置；同一栋楼可能分在几组三角形中。没有三角形的为 undefined */
export function solidsOf(meshes: ModelMesh[]) {
  const solids: (Solid | undefined)[] = [];
  for (const { positions, features, indices } of meshes)
    for (let i = 0; i < indices.length; i += 3) {
      const corners = [...indices.subarray(i, i + 3)];
      const feature = features[corners[0]];
      solids[feature] ??= emptySolid();
      const solid = solids[feature];
      for (const corner of corners) {
        const [x, y, z] = positions.subarray(3 * corner, 3 * corner + 3);
        solid.west = Math.min(solid.west, x);
        solid.east = Math.max(solid.east, x);
        solid.south = Math.min(solid.south, y);
        solid.north = Math.max(solid.north, y);
        solid.bottom = Math.min(solid.bottom, z);
        solid.top = Math.max(solid.top, z);
      }
      const { twice, inside } = planOf(positions, corners[0], corners[1], corners[2]);
      // 屋顶与底面在俯视图中方向相反：占地只取一面，体积为两者之差
      solid.areaM2 += Math.max(0, twice) / 2;
      const [za, zb, zc] = corners.map((corner) => positions[3 * corner + 2]);
      solid.volumeM3 += (twice / 6) * (za + zb + zc);
      solid.aroundEye ||= inside;
    }
  return solids;
}

/** 法线的竖直分量大于这么多的算作屋顶或底面，而不是墙 */
export const FLAT = 0.5;
/** 与底面相差不到这么多的顶点算作墙脚，米 */
const FOOT_M = 0.3;

/** 位置与贴图坐标；数据给出了法线的，接在后面 */
type Vertex = number[];
const WITHOUT_NORMAL = 5;

/** 由机位看去的张角太大：广角画面中直线是弯的，长棱须分段 */
function isLong(a: Vertex, b: Vertex) {
  const step = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const length = Math.hypot(...step);
  const along = -(a[0] * step[0] + a[1] * step[1] + a[2] * step[2]) / (length ** 2 || 1);
  const t = Math.min(1, Math.max(0, along));
  const distance = Math.hypot(a[0] + t * step[0], a[1] + t * step[1], a[2] + t * step[2]);
  return length > LONGEST_ARC * Math.max(5, distance) ? length : 0;
}

/**
 * 把太长的棱从中点断开，直到每条都足够短。断或不断只取决于棱本身，
 * 因此相邻的两个三角形在共用的棱上断在同一处，不会露出缝隙。
 */
function* divide(corners: [Vertex, Vertex, Vertex]): Generator<[Vertex, Vertex, Vertex]> {
  const [a, b, c] = corners;
  const lengths = [isLong(a, b), isLong(b, c), isLong(c, a)];
  const longest = Math.max(...lengths);
  if (longest === 0) return yield corners;
  const i = lengths.indexOf(longest);
  const [from, to, other] = [corners[i], corners[(i + 1) % 3], corners[(i + 2) % 3]];
  const middle = from.map((value, k) => (value + to[k]) / 2);
  yield* divide([from, middle, other]);
  yield* divide([middle, to, other]);
}

/** 把一组组三角形合为可以直接绘制的形体 */
export class ModelBuilder {
  private readonly positions = new GrowingArray(new Float32Array(1 << 12));
  private readonly normals = new GrowingArray(new Int8Array(1 << 12));
  private readonly uvs = new GrowingArray(new Float32Array(1 << 12));
  private readonly panes = new GrowingArray(new Float32Array(1 << 12));
  private readonly tints = new GrowingArray(new Uint8Array(1 << 12));
  private readonly glows = new GrowingArray(new Uint8Array(1 << 12));
  private readonly indices = new GrowingArray(new Uint32Array(1 << 12));
  private readonly owners = new GrowingArray(new Uint32Array(1 << 10));

  /** placements 按 features 的序号排列，空缺的不画 */
  add(mesh: ModelMesh, placements: (Placement | undefined)[]) {
    const { positions, normals, uvs, features, indices } = mesh;
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = indices.subarray(i, i + 3);
      const placement = placements[features[a]];
      if (!placement) continue;
      const normal = outwardOf(mesh, a, b, c);
      const { raiseM, baseM, groundM } = placement;
      const settled = (z: number) => (z < baseM + FOOT_M ? Math.min(z, groundM) : z);
      const vertices = [a, b, c].map((corner) => [
        positions[3 * corner],
        positions[3 * corner + 1],
        settled(positions[3 * corner + 2] + raiseM),
        uvs?.[2 * corner] ?? 0,
        uvs?.[2 * corner + 1] ?? 0,
        ...(normals?.subarray(3 * corner, 3 * corner + 3) ?? []),
      ]) as [Vertex, Vertex, Vertex];
      // 贴着地面的底面看不见
      const highest = Math.max(...vertices.map(([, , z]) => z));
      if (normal[2] < -FLAT && highest < groundM + 1) continue;
      /** 窗由这里数起；离楼近，才不会因朝向的微小误差而错开 */
      const [startX, startY] = placement.center;
      const across = Math.hypot(normal[0], normal[1]) || 1;
      const written = new Map<Vertex, number>();
      for (const piece of divide(vertices))
        for (const vertex of piece) {
          const [x, y] = vertex;
          const along = ((y - startY) * normal[0] - (x - startX) * normal[1]) / across;
          const index = written.get(vertex) ?? this.write(vertex, normal, along, placement);
          written.set(vertex, index);
          this.indices.push(index);
        }
    }
  }

  /** normal 为三角形的法线，决定它是墙还是屋顶、窗怎样排列；明暗依顶点自己的法线 */
  private write(vertex: Vertex, normal: number[], along: number, placement: Placement) {
    const [x, y, z, u, v] = vertex;
    const { groundM, floorM, bayM, seed, tint, roofTint, glow, owner } = placement;
    this.positions.push(x, y, z);
    const facing = vertex.length > WITHOUT_NORMAL ? vertex.slice(WITHOUT_NORMAL) : normal;
    this.normals.push(...facing.map((value) => Math.round(value * NORMAL_SCALE)), 0);
    this.uvs.push(u, v);
    this.panes.push(along / bayM, (z - groundM) / floorM, floorM, seed);
    this.tints.push(...(Math.abs(normal[2]) > FLAT ? roofTint : tint));
    if (glow) this.glows.push(...glow);
    this.owners.push(owner);
    return this.owners.length - 1;
  }

  finish(): ModelShape {
    return {
      positions: this.positions.finish(),
      normals: this.normals.finish(),
      uvs: this.uvs.finish(),
      panes: this.panes.finish(),
      tints: this.tints.finish(),
      glows: this.glows.finish(),
      indices: this.indices.finish(),
      owners: this.owners.finish(),
    };
  }
}
