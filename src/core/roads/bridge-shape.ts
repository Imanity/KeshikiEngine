import type { Vec3 } from '../math/vec3.ts';
import type { Span } from './spans.ts';

/** 桥上的一处，相对机位的地面，米：x 东、y 北、z 桥面 */
export interface DeckPoint {
  x: number;
  y: number;
  z: number;
  /** 桥下的地面 */
  ground: number;
  /** 由缆索吊着，其下没有桥墩 */
  hung?: boolean;
}

/** 有路灯的桥面，与有景观照明的桥塔 */
export type Lighting = 'deck' | 'floodlit';
/** 接收三角形；normal 朝外 */
export type Emit = (
  a: Vec3,
  b: Vec3,
  c: Vec3,
  normal: Vec3,
  color: Vec3,
  lighting?: Lighting,
) => void;

// 以下尺寸与颜色为示意，取公路桥与人行桥常见的值，米
const SLAB_M = { road: 1.6, foot: 0.7 };
/** 护栏的高度 */
const PARAPET_M = 0.9;
/** 桥墩的间距，桥越高越疏：高墩贵，跨度便取得大；桥面离地不到 LEAST_PIER_M 时看不出桥墩 */
const PIER_EVERY_M = 35;
const PIER_EVERY_HEIGHT = 1.6;
const LEAST_PIER_M = 3;
/** 桥墩占桥宽的比例，以及沿桥方向的厚度 */
const PIER_SHARE = 0.55;
const PIER_THICKNESS_M = { road: 1.8, foot: 0.7 };
/** 桥墩往地下多伸一截：高程数据把水面也当作地面，也不精确 */
const BURIED_M = 6;

/** 反照率：旧混凝土约 0.3，旧沥青 0.12 */
const CONCRETE: Vec3 = [0.34, 0.33, 0.31];
const ASPHALT: Vec3 = [0.09, 0.09, 0.09];
const PAINT: Vec3 = [0.5, 0.5, 0.5];
/** 离机位超过此距离的标线不到半个像素宽，不画，米；画面随人走动，走出 300 m 才重新载入 */
const LINES_WITHIN_M = 600;
/** 标线的宽度，以及边线离护栏的距离，米；与 shaders/ground.frag.glsl 一致 */
const LINE_M = 0.15;
const LINE_INSET_M = 0.4;

type Quad = [Vec3, Vec3, Vec3, Vec3];

export const quad = (
  emit: Emit,
  [a, b, c, d]: Quad,
  normal: Vec3,
  color: Vec3,
  lighting?: Lighting,
) => {
  emit(a, b, c, normal, color, lighting);
  emit(a, c, d, normal, color, lighting);
};

/** 竖直的柱子；along 为桥的走向 */
function addPier(
  emit: Emit,
  { x, y, z, ground }: DeckPoint,
  along: readonly [number, number],
  halfAcrossM: number,
  halfAlongM: number,
) {
  const across = [along[1], -along[0]] as const;
  const corner = (i: number, j: number): [number, number] => [
    x + i * halfAcrossM * across[0] + j * halfAlongM * along[0],
    y + i * halfAcrossM * across[1] + j * halfAlongM * along[1],
  ];
  const corners = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
  const outward = [[-along[0], -along[1]], across, along, [-across[0], -across[1]]];
  corners.forEach((from, i) => {
    const to = corners[(i + 1) % 4];
    const bottom = ground - BURIED_M;
    quad(
      emit,
      [
        [...from, bottom],
        [...to, bottom],
        [...to, z],
        [...from, z],
      ],
      [outward[i][0], outward[i][1], 0],
      CONCRETE,
    );
  });
}

/** 桥面由左至右的各条：右缘的位置（−1 到 1）与颜色 */
function stripsAcross({ halfWidthM, surface }: Pick<Span, 'halfWidthM' | 'surface'>) {
  const base = surface === 'walkway' ? CONCRETE : ASPHALT;
  const lines = surface === 'twoWay' ? [-1, 0, 1] : surface === 'oneWay' ? [-1, 1] : [];
  const strips = lines.flatMap((side) => {
    const center = side * (1 - LINE_INSET_M / halfWidthM);
    const half = LINE_M / 2 / halfWidthM;
    return [
      { until: center - half, color: base },
      { until: center + half, color: PAINT },
    ];
  });
  return [...strips, { until: 1, color: base }];
}

/** 一段桥：桥面、梁、两侧的护栏与下方的桥墩 */
export function addBridge(
  emit: Emit,
  points: DeckPoint[],
  span: Pick<Span, 'halfWidthM' | 'onFoot' | 'surface'>,
  lit = false,
) {
  const { halfWidthM, onFoot } = span;
  const strips = stripsAcross(span);
  const plain = strips.slice(-1);
  const kind = onFoot ? 'foot' : 'road';
  const directions = points.slice(1).map((to, i) => {
    const from = points[i];
    const length = Math.max(1e-6, Math.hypot(to.x - from.x, to.y - from.y));
    return { x: (to.x - from.x) / length, y: (to.y - from.y) / length, length };
  });
  /** 各处桥面的两侧；转弯处取前后两段的平均方向，才不会断开 */
  const sides = points.map(({ x, y }, i) => {
    const [before, after] = [
      directions[Math.max(0, i - 1)],
      directions[Math.min(i, directions.length - 1)],
    ];
    const [dx, dy] = [before.x + after.x, before.y + after.y];
    const length = Math.max(1e-6, Math.hypot(dx, dy));
    const [ax, ay] = [dy / length, -dx / length];
    const at = (side: number): [number, number] => [
      x + side * halfWidthM * ax,
      y + side * halfWidthM * ay,
    ];
    return { at, right: at(1), left: at(-1) };
  });
  let untilPier = PIER_EVERY_M / 2;
  directions.forEach((along, i) => {
    const [from, to] = [points[i], points[i + 1]];
    const [near, far] = [sides[i], sides[i + 1]];
    const slab = SLAB_M[kind];
    let left = -1;
    const isNear = Math.hypot(from.x, from.y) < LINES_WITHIN_M;
    for (const { until, color } of isNear ? strips : plain) {
      const strip: Quad = [
        [...near.at(left), from.z],
        [...near.at(until), from.z],
        [...far.at(until), to.z],
        [...far.at(left), to.z],
      ];
      quad(emit, strip, [0, 0, 1], color, lit ? 'deck' : undefined);
      left = until;
    }
    quad(
      emit,
      [
        [...near.left, from.z - slab],
        [...near.right, from.z - slab],
        [...far.right, to.z - slab],
        [...far.left, to.z - slab],
      ],
      [0, 0, -1],
      CONCRETE,
    );
    // 护栏很薄，只画一面：由外侧看与梁连成一片，由桥上看是它的背面
    for (const [side, sign] of [
      ['right', 1],
      ['left', -1],
    ] as const)
      quad(
        emit,
        [
          [...near[side], from.z - slab],
          [...far[side], to.z - slab],
          [...far[side], to.z + PARAPET_M],
          [...near[side], from.z + PARAPET_M],
        ],
        [sign * along.y, -sign * along.x, 0],
        CONCRETE,
      );
    while (untilPier < along.length) {
      const t = untilPier / along.length;
      const mix = (a: number, b: number) => a + t * (b - a);
      const at = {
        x: mix(from.x, to.x),
        y: mix(from.y, to.y),
        z: mix(from.z, to.z) - slab,
        ground: mix(from.ground, to.ground),
      };
      const heightM = at.z - at.ground;
      untilPier += Math.max(PIER_EVERY_M, PIER_EVERY_HEIGHT * heightM);
      if (heightM > LEAST_PIER_M && !(from.hung && to.hung))
        addPier(emit, at, [along.x, along.y], halfWidthM * PIER_SHARE, PIER_THICKNESS_M[kind] / 2);
    }
    untilPier -= along.length;
  });
}
