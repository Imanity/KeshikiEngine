import earcut, { flatten } from 'earcut';
import { GrowingArray } from '../math/growing-array.ts';
import type { Vec3 } from '../math/vec3.ts';
import { FLOOR_M } from './height.ts';
import { type Corner, clip, distanceToEdge, type Ring, signedArea } from './outline.ts';
import { acrossAt, apexOf, axesOf, heightAlong, profileOf, roofHeight, taperOf } from './roof.ts';

/** 外墙的样式，数值与 shaders/building.frag.glsl 一致；deck 为有路灯的桥面，floodlit 为有景观照明的桥塔 */
export const FACADE = { blank: 0, windows: 1, curtain: 2, glass: 3, deck: 4, floodlit: 5 } as const;
export type Facade = keyof typeof FACADE;

/** 一栋楼或其中一个部件。坐标以机位的地面为原点，x 东、y 北，米 */
export interface Block {
  /** 首个为外轮廓，逆时针；其余为天井，顺时针 */
  rings: Ring[];
  /** 四周地面的高度，相对机位地面 */
  ground: number;
  /** 底面与顶端离地的高度 */
  bottomM: number;
  topM: number;
  roof: { shape: string; heightM?: number; direction?: number; orientation?: string };
  facade: Facade;
  /** 反照率，线性 RGB，0–1 */
  wallColor: number[];
  roofColor: number[];
  /** 0–1，决定窗的宽窄与哪些窗亮着 */
  seed: number;
  /** 属于哪一栋楼：同一栋的各部件相同 */
  owner: number;
}

/** 每面墙的数值个数：两端的位置；底、两端的顶、层高；两端的窗序号、首层的高度、随机数 */
export const WALL_STRIDE = 12;

export interface Massing {
  walls: Float32Array;
  /** 每面墙的颜色与外墙样式 */
  wallTints: Uint8Array;
  /** 每面墙属于哪一栋楼 */
  wallOwners: Uint32Array;
  /** 屋顶的三角形：顶点位置、法线与颜色 */
  roofs: Float32Array;
  roofNormals: Int8Array;
  roofTints: Uint8Array;
}

/**
 * 墙脚往地下多伸这么多：高程数据的起伏不会让楼悬空，埋住的部分由地面遮挡。
 * 码头上的楼要一直伸到水面以下：高程数据把码头也算作地面。
 */
export const BURIED_M = 12;
/** 广角画面中直线是弯的，张角超过这么大的墙要分段；弧度 */
export const LONGEST_ARC = 0.12;
const MOST_PIECES = 48;
/** 窗的间距，米；随 seed 而异 */
export const bayWidth = (seed: number) => 2.6 + 1.8 * seed;
/** 法线以带符号的字节存放 */
export const NORMAL_SCALE = 127;

export const toByte = (value: number) => Math.round(255 * Math.min(1, Math.max(0, value)));
/** 平均反照率与外墙样式 → 顶点颜色 */
export const paint = (color: number[], facade: Facade) => [...color.map(toByte), FACADE[facade]];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 把一栋栋楼变成可以直接绘制的墙面与屋顶 */
export class MassBuilder {
  private readonly walls = new GrowingArray(new Float32Array(1 << 14));
  private readonly wallTints = new GrowingArray(new Uint8Array(1 << 12));
  private readonly wallOwners = new GrowingArray(new Uint32Array(1 << 10));
  private readonly roofs = new GrowingArray(new Float32Array(1 << 12));
  private readonly roofNormals = new GrowingArray(new Int8Array(1 << 12));
  private readonly roofTints = new GrowingArray(new Uint8Array(1 << 12));

  /** 目前为止最低与最高处，相对机位地面，米；没有墙时均为 0 */
  extent = { lowestM: 0, highestM: 0 };

  add(block: Block) {
    const { rings, ground, topM, roof } = block;
    const [outer] = rings;
    const axes = axesOf(outer, roof);
    const rise = roofHeight(roof.shape, roof.heightM, axes, topM - block.bottomM);
    const eave = ground + topM - rise;
    const profile = profileOf(roof.shape);
    const topAt = (corner: Corner) =>
      profile ? eave + rise * heightAlong(profile, acrossAt(axes, corner)) : eave;

    // 跨过屋脊的墙在屋脊处断开，两段各自倾斜
    const breaks = profile?.slice(1, -1).map(([across]) => across) ?? [];
    for (const ring of rings) this.addWalls(block, splitAt(ring, breaks, axes), eave, topAt);

    const { lowestM, highestM } = this.extent;
    this.extent = {
      lowestM: Math.min(lowestM, ground - BURIED_M),
      highestM: Math.max(highestM, ground + topM),
    };

    const tint = [...block.roofColor.map(toByte), 0];
    const taper = taperOf(roof.shape);
    if (taper && rise > 0) this.addTaper(outer, taper, eave, rise, roof.shape, axes, tint);
    else if (profile && rise > 0) {
      for (let i = 1; i < profile.length; i++) {
        const strip = rings.map((ring) =>
          clip(
            clip(ring, (c) => acrossAt(axes, c) - profile[i - 1][0]),
            (c) => profile[i][0] - acrossAt(axes, c),
          ),
        );
        this.addSurface(strip, topAt, tint);
      }
    } else this.addSurface(rings, topAt, tint);
  }

  /** 朝向已知的三角形，供桥梁使用；不计入楼的数目与轮廓 */
  addFace(
    a: Vec3,
    b: Vec3,
    c: Vec3,
    normal: Vec3,
    color: Vec3,
    facade: 'blank' | 'deck' | 'floodlit' = 'blank',
  ) {
    const tint = paint(color, facade);
    this.roofs.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) {
      this.roofNormals.push(...normal.map((value) => Math.round(value * NORMAL_SCALE)), 0);
      this.roofTints.push(...tint);
    }
    const { lowestM, highestM } = this.extent;
    this.extent = {
      lowestM: Math.min(lowestM, a[2], b[2], c[2]),
      highestM: Math.max(highestM, a[2], b[2], c[2]),
    };
  }

  finish(): Massing {
    return {
      walls: this.walls.finish(),
      wallTints: this.wallTints.finish(),
      wallOwners: this.wallOwners.finish(),
      roofs: this.roofs.finish(),
      roofNormals: this.roofNormals.finish(),
      roofTints: this.roofTints.finish(),
    };
  }

  private addWalls(block: Block, ring: Ring, eave: number, topAt: (corner: Corner) => number) {
    const { ground, bottomM, facade, wallColor, seed, owner } = block;
    const bottom = ground + (bottomM > 0 ? bottomM : -BURIED_M);
    const floorM = floorHeight(eave - ground);
    const tint = [...wallColor.map(toByte), FACADE[facade]];
    const distance = Math.min(...edges(ring).map(([a, b]) => distanceToEdge(a, b)));
    // 整栋楼用同一套水平分界，相邻两面墙的接缝处才没有缝隙
    const storeys = piecesFor(eave - bottom, distance);
    for (const [a, b] of edges(ring)) {
      if (a.cut) continue;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const bays = Math.max(1, Math.round(length / bayWidth(seed)));
      const pieces = piecesFor(length, distanceToEdge(a, b));
      for (let i = 0; i < pieces; i++) {
        const [from, to] = [i / pieces, (i + 1) / pieces];
        const start = { x: lerp(a.x, b.x, from), y: lerp(a.y, b.y, from) };
        const end = { x: lerp(a.x, b.x, to), y: lerp(a.y, b.y, to) };
        const emit = (low: number, highStart: number, highEnd: number) => {
          this.walls.push(start.x, start.y, end.x, end.y, low, highStart, highEnd, floorM);
          this.walls.push(from * bays, to * bays, ground, seed);
          this.wallTints.push(...tint);
          this.wallOwners.push(owner);
        };
        for (let s = 0; s < storeys; s++) {
          const high = lerp(bottom, eave, (s + 1) / storeys);
          emit(lerp(bottom, eave, s / storeys), high, high);
        }
        const tops = [topAt(start), topAt(end)] as const;
        if (Math.max(...tops) > eave + 0.01) emit(eave, ...tops);
      }
    }
  }

  /** 平的或沿一个方向倾斜的面 */
  private addSurface(rings: Ring[], topAt: (corner: Corner) => number, tint: number[]) {
    const kept = rings.filter((ring) => ring.length > 2);
    if (kept.length === 0 || rings[0].length < 3) return;
    const { vertices, holes } = flatten(kept.map((ring) => ring.map(({ x, y }) => [x, y])));
    const corner = (i: number): [number, number, number] => {
      const [x, y] = [vertices[2 * i], vertices[2 * i + 1]];
      return [x, y, topAt({ x, y })];
    };
    const triangles = earcut(vertices, holes);
    for (let i = 0; i < triangles.length; i += 3)
      this.addTriangle(
        corner(triangles[i]),
        corner(triangles[i + 1]),
        corner(triangles[i + 2]),
        tint,
      );
  }

  /** 由檐口向屋脊或中心收拢的面 */
  private addTaper(
    ring: Ring,
    taper: [number, number][],
    eave: number,
    rise: number,
    shape: string,
    axes: ReturnType<typeof axesOf>,
    tint: number[],
  ) {
    const at = (corner: Corner, [inward, height]: [number, number]): [number, number, number] => {
      const apex = apexOf(axes, shape, corner);
      return [lerp(corner.x, apex.x, inward), lerp(corner.y, apex.y, inward), eave + rise * height];
    };
    for (const [a, b] of edges(ring))
      for (let i = 1; i < taper.length; i++) {
        const [low, high] = [taper[i - 1], taper[i]];
        this.addTriangle(at(a, low), at(b, low), at(b, high), tint);
        this.addTriangle(at(a, low), at(b, high), at(a, high), tint);
      }
  }

  private addTriangle(a: number[], b: number[], c: number[], tint: number[]) {
    const [ux, uy, uz] = b.map((value, i) => value - a[i]);
    const [vx, vy, vz] = c.map((value, i) => value - a[i]);
    const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const length = Math.hypot(...normal);
    // 收拢到一点时，其中一个三角形没有面积
    if (length < 1e-6) return;
    // 屋顶总是朝上，与三角形的绕行方向无关
    const scale = (normal[2] < 0 ? -NORMAL_SCALE : NORMAL_SCALE) / length;
    this.roofs.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) {
      this.roofNormals.push(...normal.map((value) => Math.round(value * scale)), 0);
      this.roofTints.push(...tint);
    }
  }
}

const edges = (ring: Ring) => ring.map((a, i) => [a, ring[(i + 1) % ring.length]] as const);

const piecesFor = (length: number, distance: number) =>
  Math.min(MOST_PIECES, Math.max(1, Math.ceil(length / (LONGEST_ARC * Math.max(1, distance)))));

/** 调整层高，使楼层恰好为整数 */
export const floorHeight = (heightM: number) =>
  heightM / Math.max(1, Math.round(heightM / FLOOR_M));

/** 在给定的各条平行于屋脊的线处，把边断开 */
function splitAt(ring: Ring, breaks: number[], axes: ReturnType<typeof axesOf>): Ring {
  if (breaks.length === 0) return ring;
  return edges(ring).flatMap(([a, b]) => {
    const [from, to] = [acrossAt(axes, a), acrossAt(axes, b)];
    const cuts = breaks
      .map((at) => (at - from) / (to - from))
      .filter((t) => t > 1e-6 && t < 1 - 1e-6)
      .sort((p, q) => p - q);
    return [a, ...cuts.map((t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), cut: a.cut }))];
  });
}

export const areaOf = ([outer]: Ring[]) => Math.abs(signedArea(outer));
