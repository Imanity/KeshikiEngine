import type { ModelMesh, Placement } from './model-mesh.ts';
import { contains, type Ring } from './outline.ts';

/** 每格的边长，米；每块的格数 */
const CELL_M = 2;
const CHUNK = 64;
/** 占地的这么多已有模型，就不必再画 */
const MOSTLY = 0.5;
/** 占不到这么多的，只是沾到了边 */
const TOUCHING = 0.1;
/** 判断时沿较长的一边取几处 */
const SAMPLES = 8;
/** 细长的小片取到的不足这么多处，便改看各边的中点。例如地图上东京塔的一条塔腿，宽 0.5 m、长 35 m */
const FEW = 4;

const midpointsOf = (outline: Ring): Ring =>
  outline.map(({ x, y }, i) => {
    const next = outline[(i + 1) % outline.length];
    return { x: (x + next.x) / 2, y: (y + next.y) / 2 };
  });

/** 两份数据都有的高楼，高度之比几乎都在 0.7 以上，其余在 0.6 以下，中间是空档 */
const SHORT = 0.6;

/** 模型是否缺了地图上的这栋楼：测量以后才建成，或只收录了裙楼 */
export const fallsShort = (modelM: number, statedM: number) => modelM < SHORT * statedM;

/** 城市模型的占地：俯视的格子图，记着各处是哪一栋楼。只有画出了模型的地方才占内存 */
export class Footprints {
  private readonly chunks = new Map<string, Uint32Array>();

  mark({ positions, features, indices }: ModelMesh, placements: (Placement | undefined)[]) {
    for (let i = 0; i < indices.length; i += 3) {
      const placement = placements[features[indices[i]]];
      if (!placement) continue;
      const triangle = [...indices.subarray(i, i + 3)].map((corner) => ({
        x: positions[3 * corner],
        y: positions[3 * corner + 1],
      }));
      this.fill(triangle, placement.owner);
    }
  }

  /** 标出 outline 以内的各格 */
  fill(outline: Ring, owner: number) {
    const cells = (values: number[]) => [
      Math.ceil(Math.min(...values) / CELL_M - 0.5),
      Math.floor(Math.max(...values) / CELL_M - 0.5),
    ];
    const [left, right] = cells(outline.map(({ x }) => x));
    const [bottom, top] = cells(outline.map(({ y }) => y));
    for (let y = bottom; y <= top; y++)
      for (let x = left; x <= right; x++)
        if (contains(outline, (x + 0.5) * CELL_M, (y + 0.5) * CELL_M)) this.put(x, y, owner);
  }

  private put(x: number, y: number, owner: number) {
    const key = `${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)}`;
    const chunk = this.chunks.get(key) ?? new Uint32Array(CHUNK * CHUNK);
    this.chunks.set(key, chunk);
    chunk[(y & (CHUNK - 1)) * CHUNK + (x & (CHUNK - 1))] = owner + 1;
  }

  /** 某处是哪一栋，没有时为 null */
  ownerAt(east: number, north: number) {
    const [x, y] = [Math.floor(east / CELL_M), Math.floor(north / CELL_M)];
    const chunk = this.chunks.get(`${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)}`);
    const owner = chunk?.[(y & (CHUNK - 1)) * CHUNK + (x & (CHUNK - 1))] ?? 0;
    return owner > 0 ? owner - 1 : null;
  }

  /** 一处轮廓以内有哪几栋，各占多大的比例 */
  private sharesIn(outline: Ring) {
    const shares = new Map<number, number>();
    if (this.chunks.size === 0) return shares;
    const [xs, ys] = [outline.map(({ x }) => x), outline.map(({ y }) => y)];
    const [west, south] = [Math.min(...xs), Math.min(...ys)];
    const [width, height] = [Math.max(...xs) - west, Math.max(...ys) - south];
    const step = Math.max(width, height) / SAMPLES;
    const inside: Ring = [];
    for (let y = south + step / 2; y < south + height; y += step)
      for (let x = west + step / 2; x < west + width; x += step)
        if (contains(outline, x, y)) inside.push({ x, y });
    const points = inside.length < FEW ? midpointsOf(outline) : inside;
    for (const { x, y } of points) {
      const owner = this.ownerAt(x, y);
      if (owner !== null) shares.set(owner, (shares.get(owner) ?? 0) + 1);
    }
    for (const [owner, count] of shares) shares.set(owner, count / points.length);
    return shares;
  }

  /** 地图上的一栋楼，若大部分已有模型，便是其中占地最多的一栋；否则为 null */
  replacing(outline: Ring) {
    const shares = [...this.sharesIn(outline)];
    if (shares.reduce((sum, [, share]) => sum + share, 0) < MOSTLY) return null;
    return shares.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  }

  /** 一处轮廓以内有哪几栋；两份数据的位置略有出入，只沾到边的邻楼不算 */
  within(outline: Ring) {
    return [...this.sharesIn(outline)].flatMap(([owner, share]) =>
      share >= TOUCHING ? owner : [],
    );
  }
}
