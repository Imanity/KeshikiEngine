import { type LeafDates, leafDatesOf } from '../forest/leaf-calendar.ts';
import type { Vec3 } from '../math/vec3.ts';
import type { Landmark, placeLandmark } from './landmark.ts';

/** 单独建模的一棵名木。各部分的样子与四周的树一样，由树的着色器画出 */
export interface LoneTree {
  /** 每个顶点的数值见 core/forest/tree-shape.ts，但位置以树脚为原点，米 */
  vertices: Float32Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
  /** 树脚，坐标同建筑 */
  root: Vec3;
  heightM: number;
  /** 树冠的中轴在树脚以东、以北多远，米；斜着长的树，树冠不在树脚正上方 */
  axis: [east: number, north: number];
  /** 树冠的半径，米 */
  radiusM: number;
  /** 由多高处开始有枝叶，以树高为 1 */
  base: number;
  leaf: Vec3;
  bark: Vec3;
  /** 照片中所见的长叶与落叶的日子；没有的由纬度与海拔推算 */
  leafDates?: LeafDates;
}

/** 每片枝叶四个角在贴图中的位置，按顶点的次序 */
const CORNERS = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
/** 树冠里面的枝叶照到的光，以枝头为 1 */
const INNERMOST = 0.4;
/** 枝干受遮蔽后剩下的亮度，与 core/forest/tree-shape.ts 一致 */
const LIMB_SHADE = 0.75;
/** 每一片都是上明下暗，相差这么多，每米 */
const SHADE_PER_M = 0.35;

export const isLoneTree = ({ parts }: Pick<Landmark, 'parts'>) =>
  parts.some(({ leaves }) => leaves);

/** 某一分位的数 */
const quantile = (values: number[], share: number) =>
  values.toSorted((a, b) => a - b)[Math.floor(share * (values.length - 1))];

/** 由放好的精细模型得到可以直接绘制的一棵树 */
export function loneTreeOf(
  { heightM, parts, leafDates }: Landmark,
  {
    mesh: { positions, normals, features, indices },
    center: [east, north],
    groundM,
  }: ReturnType<typeof placeLandmark>,
): LoneTree {
  const count = positions.length / 3;
  const at = (i: number): Vec3 => [
    positions[3 * i] - east,
    positions[3 * i + 1] - north,
    positions[3 * i + 2] - groundM,
  ];
  const isLeaf = (i: number) => parts[features[i]].leaves === true;
  const leafy = Array.from({ length: count }, (_, i) => i)
    .filter(isLeaf)
    .map(at);
  const middleOf = (axis: 0 | 1) =>
    quantile(
      leafy.map((place) => place[axis]),
      0.5,
    );
  const axis: LoneTree['axis'] = [middleOf(0), middleOf(1)];
  const radiusM = quantile(
    leafy.map(([x, y]) => Math.hypot(x - axis[0], y - axis[1])),
    0.95,
  );
  const base =
    quantile(
      leafy.map(([, , z]) => z),
      0.02,
    ) / heightM;
  const middleM = (0.5 + 0.5 * base) * heightM;
  const vertices: number[] = [];
  /** 这一构件由第几个顶点起 */
  let first = 0;
  for (let i = 0; i < count; i++) {
    if (features[i] !== features[first]) first = i;
    const place = at(i);
    const normal = normals?.subarray(3 * i, 3 * i + 3) ?? [0, 0, 1];
    if (!isLeaf(i)) {
      vertices.push(...place, ...normal, -1, -1, LIMB_SHADE);
      continue;
    }
    const card = first + 4 * Math.floor((i - first) / 4);
    const cardM = (at(card)[2] + at(card + 2)[2]) / 2;
    const depth = Math.hypot(
      (place[0] - axis[0]) / radiusM,
      (place[1] - axis[1]) / radiusM,
      (cardM - middleM) / (heightM - middleM),
    );
    const open = INNERMOST + (1 - INNERMOST) * Math.min(1, depth);
    const shade = Math.min(1.15, open * (1 + SHADE_PER_M * (place[2] - cardM)));
    vertices.push(...place, ...normal, ...CORNERS[(i - first) % 4], shade);
  }
  const colorOf = (leaves: boolean) =>
    parts.find((part) => (part.leaves === true) === leaves)?.color as Vec3;
  return {
    vertices: Float32Array.from(vertices),
    indices: Uint32Array.from(indices),
    root: [east, north, groundM],
    heightM,
    axis,
    radiusM,
    base,
    leaf: colorOf(true),
    bark: colorOf(false),
    ...(leafDates && { leafDates: leafDatesOf(leafDates) }),
  };
}
