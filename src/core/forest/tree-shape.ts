import { randomizer } from '../math/random.ts';
import type { Vec3 } from '../math/vec3.ts';

/** 树种 */
export const CONIFER = 0;
export const BROADLEAF = 1;

/** 树冠的样子，以树高为 1 */
interface Crown {
  /** 由多高处开始有枝叶 */
  base: number;
  radius: number;
  /** 枝梢垂到多低 */
  droop: number;
}

/** 密林中的树只在高处有枝叶；孤树的枝叶几乎垂到地面，也宽得多。形状为示意 */
export const CROWNS: Crown[] = [
  { base: 0.38, radius: 0.12, droop: 0.33 },
  { base: 0.1, radius: 0.18, droop: 0.02 },
  { base: 0.45, radius: 0.18, droop: 0.45 },
  { base: 0.2, radius: 0.36, droop: 0.15 },
];
/** 四周的树多于这一比例时，长成密林中的样子 */
export const CROWDED = 0.8;
export const crownOf = (kind: number, crowding: number) => 2 * kind + Number(crowding < CROWDED);

/** 枝叶贴图的四角至多伸到半径的多少倍 */
export const CROWN_MARGIN = 1.5;

/** 每种树冠有几棵长得不同的 */
export const LOOKS = 2;

/** 每个顶点的数值：位置、法线（以树高为 1）；枝叶贴图中的位置，枝干处为 −1；受遮蔽后剩下的亮度 */
export const TREE_VERTEX_STRIDE = 9;

export interface TreeMesh {
  vertices: Float32Array<ArrayBuffer>;
  indices: Uint16Array<ArrayBuffer>;
}

const add = (a: Vec3, b: Vec3, scale = 1): Vec3 => [
  a[0] + scale * b[0],
  a[1] + scale * b[1],
  a[2] + scale * b[2],
];
const scaled = (a: Vec3, scale: number): Vec3 => [scale * a[0], scale * a[1], scale * a[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec3): Vec3 => {
  const length = Math.hypot(...a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};
/** 与 axis 垂直的两个方向 */
function sidesOf(axis: Vec3): [Vec3, Vec3] {
  const side = unit(cross(axis, Math.abs(axis[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
  return [side, cross(side, axis)];
}

class MeshBuilder {
  private readonly vertices: number[] = [];
  private readonly indices: number[] = [];

  private push(at: Vec3, normal: Vec3, uv: [number, number], shade: number) {
    return this.vertices.push(...at, ...normal, ...uv, shade) / TREE_VERTEX_STRIDE - 1;
  }

  /** 一段枝干，由粗到细。主干的各段以水平的圆相接，才没有接缝 */
  addLimb(
    from: Vec3,
    to: Vec3,
    [thick, thin]: [number, number],
    { sides, shade, isTrunk = false }: { sides: number; shade: number; isTrunk?: boolean },
  ) {
    const [u, v]: Vec3[] = isTrunk
      ? [
          [1, 0, 0],
          [0, 1, 0],
        ]
      : sidesOf(unit(add(to, from, -1)));
    const rings = [
      [from, thick],
      [to, thin],
    ].map(([center, radius]) =>
      Array.from({ length: sides }, (_, i) => {
        const angle = (2 * Math.PI * i) / sides;
        const out = add(scaled(u, Math.cos(angle)), v, Math.sin(angle));
        return this.push(add(center as Vec3, out, radius as number), out, [-1, -1], shade);
      }),
    );
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      const [a, b, c, d] = [rings[0][i], rings[0][next], rings[1][i], rings[1][next]];
      this.indices.push(a, b, c, c, b, d);
    }
  }

  /** 一片枝叶：由 corner 起，沿 along 与 across 展开；shadeAt 为各处的亮度 */
  addSpray(
    corner: Vec3,
    along: Vec3,
    across: Vec3,
    normal: Vec3,
    shadeAt: (spot: Vec3, along: number) => number,
  ) {
    const at = (i: number, j: number) => {
      const spot = add(add(corner, along, i), across, j);
      return this.push(spot, normal, [i, j], shadeAt(spot, i));
    };
    const [a, b, c, d] = [at(0, 0), at(1, 0), at(0, 1), at(1, 1)];
    this.indices.push(a, b, c, c, b, d);
  }

  finish(): TreeMesh {
    return {
      vertices: Float32Array.from(this.vertices),
      indices: Uint16Array.from(this.indices),
    };
  }
}

/** 轮生的枝条相邻两根转过的角度：黄金角，由上看去便不会重叠成行 */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** 针叶树：笔直的主干，枝条越高越短，由下垂渐渐变为上扬 */
function growConifer({ base, radius }: Crown, random: () => number) {
  const mesh = new MeshBuilder();
  const girth = 0.0125;
  const lean = [0.012 * (random() - 0.5), 0.012 * (random() - 0.5)];
  const trunkAt = (z: number): Vec3 => [lean[0] * z, lean[1] * z, z];
  const girthAt = (z: number) => girth * (1 - 0.9 * z);
  for (let i = 0; i < 5; i++) {
    const [low, high] = [i / 5 - (i === 0 ? 0.02 : 0), (i + 1) / 5];
    mesh.addLimb(trunkAt(low), trunkAt(high), [girthAt(low), girthAt(high)], {
      sides: 7,
      // 枝叶之间的主干照不到多少光
      shade: low < base ? 0.8 : 0.4,
      isTrunk: true,
    });
  }
  const count = Math.round(60 + 50 * (1 - base));
  for (let i = 0; i < count; i++) {
    const up = (i + random()) / count;
    const z = base + (0.985 - base) * up;
    const azimuth = i * GOLDEN_ANGLE + 0.6 * random();
    // 最下面几层被遮住光，反而短一些
    const taper = (1 - up) ** 0.8 * Math.min(1, 0.55 + 4 * up);
    const length = radius * (0.16 + 0.9 * taper) * (0.75 + 0.35 * random());
    const rise = -0.35 + 0.75 * up + 0.15 * (random() - 0.5);
    const out = unit([Math.cos(azimuth), Math.sin(azimuth), rise]);
    const from = trunkAt(z);
    mesh.addLimb(from, add(from, out, 0.8 * length), [0.16 * girth, 0.05 * girth], {
      sides: 3,
      shade: 0.6,
    });
    const [side, upward] = sidesOf(out);
    /** 小枝由枝条两侧交替斜出，枝头还有一根；越靠外越短 */
    const sprigs = 3 + Math.round(24 * length);
    for (let j = 0; j <= sprigs; j++) {
      const isTip = j === sprigs;
      const t = isTip ? 0.62 : 0.06 + (0.72 * j) / sprigs;
      const turn = isTip ? 0 : (j % 2 === 0 ? 1 : -1) * (0.75 + 0.35 * random());
      const own = isTip ? 0.42 * length + 0.01 : length * (0.62 - 0.4 * t) + 0.012;
      const droop = -0.12 - 0.3 * random();
      const along = unit(
        add(add(scaled(out, Math.cos(turn)), side, Math.sin(turn)), upward, droop * (1 - up)),
      );
      const [flat, over] = sidesOf(along);
      // 小枝或平展、或下垂，由侧面看才不会只剩一条线
      const across = unit(add(flat, over, (j % 4 < 2 ? 1 : -1) * (0.4 + 1.1 * random())));
      const normal = cross(across, along);
      const width = 0.62 * own + 0.014;
      mesh.addSpray(
        add(add(from, out, t * length), across, -width / 2),
        scaled(along, own),
        scaled(across, width),
        normal[2] < 0 ? scaled(normal, -1) : normal,
        (_, tip) => 0.42 + 0.5 * t + 0.2 * tip,
      );
    }
  }
  return mesh.finish();
}

interface Node {
  at: Vec3;
  parent: number;
  /** 枝头的数目：枝干的截面积与它成正比 */
  load: number;
}

/** 主干分成几段 */
const TRUNK_NODES = 10;

/** 阔叶树：先定下一簇簇叶子在哪里，再由近到远把它们接到已有的枝干上 */
function growBroadleaf({ base, radius }: Crown, random: () => number) {
  const mesh = new MeshBuilder();
  const [middle, half] = [(1 + base) / 2, (1 - base) / 2];
  // 密林中的主干一直伸到树冠深处，孤树的较早分叉
  const fork = base + (radius < 0.25 ? 1.35 : 0.8) * half;
  const bend = [0.05 * (random() - 0.5), 0.05 * (random() - 0.5)];
  const nodes: Node[] = Array.from({ length: TRUNK_NODES }, (_, i) => {
    const z = (fork * i) / (TRUNK_NODES - 1);
    const sway = Math.sin((1.6 * Math.PI * z) / fork);
    return { at: [bend[0] * sway, bend[1] * sway, i === 0 ? -0.02 : z], parent: i - 1, load: 0 };
  });
  const phase = 2 * Math.PI * random();
  const count = Math.round(34 + 110 * radius);
  const clusters = Array.from({ length: count }, (_, i): Vec3 => {
    // 在球面上均匀散开，多数靠外
    const up = 1 - (2 * (i + 0.5)) / count;
    const across = Math.sqrt(1 - up * up);
    const azimuth = i * GOLDEN_ANGLE;
    // 树冠由几个大的团块组成，轮廓才有凹凸
    const lobe = 0.5 + 0.5 * Math.sin(3 * azimuth + phase + 4 * up) * Math.cos(2 * azimuth - phase);
    const reach = (0.68 + 0.26 * lobe) * (0.45 + 0.55 * random() ** 0.45);
    return [
      radius * reach * across * Math.cos(azimuth),
      radius * reach * across * Math.sin(azimuth),
      // 下半边较平
      middle + half * reach * (up < 0 ? 0.8 * up : up),
    ];
  });
  const top: Vec3 = [0, 0, base];
  const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  clusters.sort((a, b) => distance(a, top) - distance(b, top));
  for (const cluster of clusters) {
    let [parent, least] = [0, Number.POSITIVE_INFINITY];
    nodes.forEach(({ at }, i) => {
      // 枝条总是向上、向外长，不由更高处垂下来
      const cost = distance(at, cluster) + 1.2 * Math.max(0, at[2] - cluster[2] + 0.02);
      if (at[2] > 0.7 * base && cost < least) [parent, least] = [i, cost];
    });
    const from = nodes[parent].at;
    const halfway = add(from, add(cluster, from, -1), 0.5);
    halfway[2] += 0.12 * distance(from, cluster);
    nodes.push({ at: halfway, parent, load: 0 }, { at: cluster, parent: nodes.length, load: 1 });
  }
  for (let i = nodes.length - 1; i > 0; i--) nodes[nodes[i].parent].load += nodes[i].load;
  const girth = 0.012 + 0.018 * radius;
  /** 主干上只分出细枝时，也由下往上逐渐变细，不会忽然断开 */
  const girths = nodes.map(({ load }, i) =>
    Math.max(i < TRUNK_NODES ? 1 - (0.85 * i) / TRUNK_NODES : 0, Math.sqrt(load / count)),
  );
  nodes.forEach((node, i) => {
    if (i === 0) return;
    const from = nodes[node.parent];
    const [whole, own] = [girth * girths[node.parent], girth * girths[i]];
    const isTrunk = i < TRUNK_NODES;
    // 树根处略粗
    const thick = isTrunk ? whole * (i === 1 ? 1.3 : 1) : Math.min(whole, 1.25 * own);
    mesh.addLimb(from.at, node.at, [thick, Math.max(own, 0.0007)], {
      sides: isTrunk ? 9 : 4,
      shade: 0.75,
      isTrunk,
    });
  });
  const size = 0.78 * radius ** 0.75 * half ** 0.25;
  for (const at of clusters) {
    const outward = unit([at[0], at[1], (at[2] - middle) * (radius / half)]);
    const depth = Math.hypot(at[0] / radius, at[1] / radius, (at[2] - middle) / half);
    const shade =
      (0.4 + 0.6 * Math.min(1, depth)) * (at[2] > middle ? 1 : 0.85) * (0.85 + 0.3 * random());
    // 三片互相交叉，由哪个方向看都有一片大致正对眼睛
    const [side, upward] = sidesOf(unit([random() - 0.5, random() - 0.5, random() - 0.5]));
    const own = size * (0.75 + 0.4 * random());
    for (const [u, v] of [
      [side, upward],
      [side, cross(side, upward)],
      [upward, cross(side, upward)],
    ]) {
      const corner = add(add(at, u, -own / 2), v, -own / 2);
      // 每一簇都是上明下暗
      mesh.addSpray(corner, scaled(u, own), scaled(v, own), outward, (spot) =>
        Math.min(1.15, shade * (1 + (0.9 * (spot[2] - at[2])) / own)),
      );
    }
  }
  return mesh.finish();
}

/** 某种树冠的第 look 棵；形状可复现 */
export const growTree = (crown: number, look: number) =>
  (crown < 2 * BROADLEAF ? growConifer : growBroadleaf)(
    CROWNS[crown],
    randomizer(101 * crown + look + 1),
  );
